/**
 * Tree-sitter based semantic detection for extracted/inlined/renamed functions.
 *
 * This replaces the heuristic post-hoc passes (3, 4, 5) in pierre-model.ts with proper
 * AST analysis using web-tree-sitter — the same approach sem-jiff uses.
 *
 * The detection logic is ported from sem-jiff's src/inline.ts, src/extract.ts, and
 * src/structure.ts, simplified to cover the most common cases:
 * - Extracted: a new function whose body statements match deleted statements from another function
 * - Inlined: a deleted function whose body statements appear inside an existing function
 * - Renamed: identifier substitution between paired declarations
 */

let Parser: any = null;
let tsLanguage: any = null;
let initialized = false;

export async function initTreeSitter(): Promise<boolean> {
  if (initialized) return true;
  try {
    const wasmUrl = "/engine/tree-sitter.wasm";
    const grammarUrl = "/engine/grammars/tree-sitter-typescript.wasm";
    
    // Dynamic import of web-tree-sitter
    const TS = await import("web-tree-sitter");
    Parser = TS.default || TS;
    await Parser.init({ locateFile: () => wasmUrl });
    
    tsLanguage = await Parser.Language.load(grammarUrl);
    initialized = true;
    return true;
  } catch (e) {
    console.warn("[tree-sitter] Failed to initialize:", e);
    return false;
  }
}

export interface AstDetectionResult {
  /** Lines that were extracted into a new function: [oldStartLine, oldEndLine, newFuncName] */
  extracted: Array<{ oldLines: number[]; newFuncName: string; newStartLine: number }>;
  /** Lines that were inlined from a deleted function: [deletedFuncName, newLines] */
  inlined: Array<{ deletedFuncName: string; newLines: number[]; oldStartLine: number }>;
  /** Identifier renames: [oldName, newName, lineNumbers] */
  renamed: Array<{ oldName: string; newName: string; lines: number[] }>;
}

interface FuncInfo {
  name: string;
  startLine: number;
  endLine: number;
  bodyStatements: Array<{ startLine: number; endLine: number; text: string }>;
}

function extractFunctions(root: any): FuncInfo[] {
  const funcs: FuncInfo[] = [];
  
  function walk(node: any) {
    if (!node) return;
    
    // Match function declarations and method definitions
    const isFuncDecl = node.type === "function_declaration" || 
                       node.type === "method_definition" ||
                       node.type === "function" ||
                       node.type === "arrow_function" ||
                       node.type === "function_signature";
    
    if (isFuncDecl) {
      const nameNode = node.childForFieldName?.("name") || 
                       node.children?.find((c: any) => c?.type === "identifier" || c?.type === "property_identifier");
      const name = nameNode?.text || "";
      
      // Find the body
      const body = node.childForFieldName?.("body") || 
                   node.children?.find((c: any) => c?.type === "statement_block");
      
      if (name && body) {
        const statements: FuncInfo["bodyStatements"] = [];
        for (let i = 0; i < body.namedChildCount; i++) {
          const stmt = body.namedChild(i);
          if (stmt) {
            statements.push({
              startLine: stmt.startPosition.row + 1,
              endLine: stmt.endPosition.row + 1,
              text: stmt.text.trim(),
            });
          }
        }
        
        funcs.push({
          name,
          startLine: node.startPosition.row + 1,
          endLine: node.endPosition.row + 1,
          bodyStatements: statements,
        });
      }
    }
    
    for (let i = 0; i < (node.namedChildCount || 0); i++) {
      walk(node.namedChild(i));
    }
  }
  
  walk(root);
  return funcs;
}

function statementSimilarity(a: string, b: string): number {
  const tokensA = a.match(/\S+/g) || [];
  const tokensB = b.match(/\S+/g) || [];
  if (!tokensA.length && !tokensB.length) return 1;
  if (!tokensA.length || !tokensB.length) return 0;
  
  const setB = new Set(tokensB);
  const shared = tokensA.filter(t => setB.has(t)).length;
  return shared / Math.max(tokensA.length, tokensB.length);
}

export function detectSemantics(oldCode: string, newCode: string): AstDetectionResult | null {
  if (!Parser || !tsLanguage) return null;
  
  try {
    const parser = new Parser();
    parser.setLanguage(tsLanguage);
    
    const oldTree = parser.parse(oldCode);
    const newTree = parser.parse(newCode);
    
    const oldFuncs = extractFunctions(oldTree.rootNode);
    const newFuncs = extractFunctions(newTree.rootNode);
    
    const result: AstDetectionResult = { extracted: [], inlined: [], renamed: [] };
    
    // Detect extracted functions: new function whose body matches old function's body statements
    for (const newFunc of newFuncs) {
      for (const oldFunc of oldFuncs) {
        if (newFunc.name === oldFunc.name) continue;
        
        let matchCount = 0;
        const matchedOldLines: number[] = [];
        
        for (const newStmt of newFunc.bodyStatements) {
          for (const oldStmt of oldFunc.bodyStatements) {
            if (statementSimilarity(newStmt.text, oldStmt.text) >= 0.7) {
              matchCount++;
              matchedOldLines.push(oldStmt.startLine);
              break;
            }
          }
        }
        
        // If more than half the new function's body matches the old function's body
        if (matchCount >= Math.max(1, newFunc.bodyStatements.length * 0.5)) {
          result.extracted.push({
            oldLines: matchedOldLines,
            newFuncName: newFunc.name,
            newStartLine: newFunc.startLine,
          });
        }
      }
    }
    
    // Detect inlined functions: old function that's gone, whose body appears in a new/existing function
    const newFuncNames = new Set(newFuncs.map(f => f.name));
    for (const oldFunc of oldFuncs) {
      if (newFuncNames.has(oldFunc.name)) continue; // still exists
      
      for (const newFunc of newFuncs) {
        let matchCount = 0;
        const matchedNewLines: number[] = [];
        
        for (const oldStmt of oldFunc.bodyStatements) {
          for (const newStmt of newFunc.bodyStatements) {
            if (statementSimilarity(oldStmt.text, newStmt.text) >= 0.7) {
              matchCount++;
              matchedNewLines.push(newStmt.startLine);
              break;
            }
          }
        }
        
        if (matchCount >= Math.max(1, oldFunc.bodyStatements.length * 0.5)) {
          result.inlined.push({
            deletedFuncName: oldFunc.name,
            newLines: matchedNewLines,
            oldStartLine: oldFunc.startLine,
          });
        }
      }
    }
    
    // Detect renames: same function structure but with identifier substitutions
    for (const oldFunc of oldFuncs) {
      for (const newFunc of newFuncs) {
        if (oldFunc.name === newFunc.name) continue;
        if (oldFunc.bodyStatements.length !== newFunc.bodyStatements.length) continue;
        if (oldFunc.bodyStatements.length === 0) continue;
        
        let structMatch = 0;
        for (let i = 0; i < oldFunc.bodyStatements.length; i++) {
          if (statementSimilarity(oldFunc.bodyStatements[i].text, newFunc.bodyStatements[i].text) >= 0.6) {
            structMatch++;
          }
        }
        
        if (structMatch >= oldFunc.bodyStatements.length * 0.7) {
          const lines = newFunc.bodyStatements.map(s => s.startLine);
          result.renamed.push({ oldName: oldFunc.name, newName: newFunc.name, lines });
        }
      }
    }
    
    oldTree.delete();
    newTree.delete();
    parser.delete();
    
    return result;
  } catch (e) {
    console.warn("[tree-sitter] Detection failed:", e);
    return null;
  }
}
