/**
 * diffs.work · DSH browser half — TypeScript source.
 *
 * Built to `lib/client.js` by `scripts/build-dsh-plugin.mjs`; the shipped artifact is a
 * plain IIFE because the host loads it through `window.__ModuleLoader__.load`, and a
 * module table is not a bundler: no imports may survive the build.
 *
 * Typed against the small surface that actually exists here (the module table's
 * `require`, the slot context, the tool payload). `types.ts` in this folder declares it.
 */
/**
 * diffs.work · DSH browser half.
 *
 * What a person sees, in three places:
 *
 *   1. `tool.call.toolview` keyed `diff_compare` — every comparison the agent
 *      makes renders as a diff card in the conversation: file pair, +/− counts,
 *      hunks with add/del/modify, and a link to the full local viewer.
 *   2. `sidebar.footer.action` — a "Changes" button that opens the pending list:
 *      every comparison of this session, newest first, each expandable, with
 *      "open in local viewer" per row.
 *   3. `conversation.composer.dock` — a one-line strip while the list is open:
 *      what the agent just compared, and whether the local viewer is running.
 *
 * Host half lives in `index.js` of the same package; it registers the
 * `diff_compare` tool and the `/diff-*` commands. The card only renders what the
 * tool already returned, so no extra request is made to draw it.
 *
 * Loaded through `window.__ModuleLoader__.load({ id, factory })`; React comes
 * from the module table, never bundled.
 */
import type { DiffPayload, DiffRecord, DiffRow, DiffHunk, ReactLike, SlotContext } from "./types";

/** Replaced at build time with the bundle's timestamp (see scripts/build-dsh-plugin.mjs). */
declare const __DIFFS_BUILD_STAMP__: string;
// The site's highlighter, not a copy of it. `highlight.ts` depends only on `@diffs/core-code`
// (plain TypeScript, no DOM) and compiles into this bundle at ~10 KB, so the card colours a line
// exactly as the website does — the plugin having its own colouring is how the two drifted.
import { highlight } from "../../../packages/diff-ui/src/lib/highlight";
import { darkTokenDeclaration, tokenDeclaration } from "../../../packages/diff-ui/src/lib/token-colours";
import { numberCss, rowCss } from "../../../packages/diff-ui/src/lib/diff-metrics";
// The site's ruler marks are a pure function over hunks; only the drawing differs per surface.
import { rulerMarksFrom } from "../../../packages/diff-ui/src/lib/ruler-marks";
// The site's OWN diff view, not a copy of it. This is the "one rendering" the plugin kept
// drifting from: the card drew its own rows while the site drew RichHunkView, so the two looked
// like different products whenever either changed. The remaining gap is styling — the site's view
// paints with Tailwind classes and the host has no Tailwind — so the card injects the site's
// compiled stylesheet once (it carries no preflight reset, so it cannot restyle the host).
import { RichHunkView } from "../../../packages/diff-ui/src/views/hunk-view";
import { I18nProvider } from "../../../packages/i18n/src/index";
// Injected by scripts/build-dsh-plugin.mjs as a build-time constant: the compiled stylesheet's file
// name carries a content hash, and the file does not exist at all on a clean checkout.
declare const __DIFFS_SITE_CSS__: string;

;(function () {
  "use strict";

  var ID = "@diffs/dsh-plugin";
  /** Build stamp: lets the running page say WHICH build it loaded. */
  var BUILD = typeof __DIFFS_BUILD_STAMP__ === "string" ? __DIFFS_BUILD_STAMP__ : "dev";
  /** Local viewer address, overridable from the plugin's settings row (`localUrl`). */
  var DEFAULT_LOCAL = "http://127.0.0.1:5279";

  /** Kind → label + colour, kept in one place so the card and the list agree. */
  var OP = {
    add: { label: "增", cls: "dsw-diffs-op-add", sign: "+" },
    del: { label: "删", cls: "dsw-diffs-op-del", sign: "-" },
    mod: { label: "改", cls: "dsw-diffs-op-mod", sign: "~" },
    move: { label: "移", cls: "dsw-diffs-op-move", sign: ">" },
  };

  /** Per-session comparison records, newest first. Capped so a long session stays light. */
  var MAX_RECORDS = 50;
  /** Monotonic per-record sequence, for the tail's watermark. */
  var SEQ = 0;
  var state: { records: DiffRecord[]; listeners: Array<() => void>; open: boolean } = { records: [], listeners: [], open: false };

  function localBase(ctx: { get?(name: string): any } | null): string {
    try {
      var forms = ctx && ctx.get ? ctx.get("configForms") : null;
      var form = forms && forms.get ? forms.get(ID) : null;
      var value = form && form.getSnapshot ? form.getSnapshot().value : null;
      if (value && typeof value.localUrl === "string" && value.localUrl) return value.localUrl.replace(/\/$/, "");
    } catch (e) {
      /* config is optional */
    }
    return DEFAULT_LOCAL;
  }

  function notify() {
    var list = state.listeners.slice();
    for (var i = 0; i < list.length; i++) {
      try {
        list[i]();
      } catch (e) {
        /* a broken subscriber must not stop the rest */
      }
    }
  }

  function subscribe(fn: () => void): () => void {
    state.listeners.push(fn);
    return function () {
      var i = state.listeners.indexOf(fn);
      if (i >= 0) state.listeners.splice(i, 1);
    };
  }

  /** Add one record; de-duplicated by the tool call id so re-renders do not spam. */
  function record(entry: DiffRecord): void {
    for (var i = 0; i < state.records.length; i++) {
      if (state.records[i].id === entry.id) return;
    }
    // A monotonic number per record: the tail uses it to decide what it has already drawn.
    entry.seq = SEQ++;
    state.records.unshift(entry);
    if (state.records.length > MAX_RECORDS) state.records.length = MAX_RECORDS;
    notify();
  }

  // ------------------------------------------------------------------ parsing

  /** Widen a row op into the four states the card draws. */
  function opOf(line: Partial<DiffRow> & { kind?: string }): DiffRow["op"] {
    var op = String(line.op || line.kind || "same");
    if (op === "add" || op === "insert" || op === "ins") return "add";
    if (op === "del" || op === "delete" || op === "remove") return "del";
    if (op === "mod" || op === "update" || op === "upd-del" || op === "upd-ins") return "mod";
    if (op === "move") return "move";
    return "same";
  }

  /** The tool result text is JSON (see the host half's render()); tolerate prose too. */
  /** The tool result, wherever this host puts it. Logged once per call in the console. */
  /**
   * Read a unified patch into the shape the card draws.
   *
   * The host hands the tool result back as `[{ type: "text", text: "--- a\n+++ b\n@@ ... @@ ..." }]`
   * — a patch, not JSON — so `parseResult` found no braces and the card said "两版内容一致" for a
   * pair that plainly differed. The patch is enough to draw every row.
   */
  function parseUnified(text: string): DiffPayload | null {
    var lines = String(text).split("\n");
    var first = -1;
    for (var i = 0; i < lines.length; i++) if (/^@@ /.test(lines[i])) { first = i; break; }
    if (first < 0) return null;
    var hunks: DiffHunk[] = [{ header: lines[first], lines: [] }];
    var cur = hunks[0];
    var oldNo = 0;
    var newNo = 0;
    var m = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(lines[first]);
    if (m) { oldNo = parseInt(m[1], 10); newNo = parseInt(m[2], 10); }
    for (var j = first + 1; j < lines.length; j++) {
      var l = lines[j];
      if (/^@@ /.test(l)) {
        var mm = /^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/.exec(l);
        if (mm) { oldNo = parseInt(mm[1], 10); newNo = parseInt(mm[2], 10); }
        cur = { header: l, lines: [] };
        hunks.push(cur);
        continue;
      }
      // `DiffRow` spells an insertion `add` and its line numbers `oldLine`/`newLine`. This parser
      // used the patch notation (`ins`, `oldNo`) instead, so an inserted line from a unified diff
      // was not counted and its line numbers never reached the gutter.
      if (l.charAt(0) === "+") { cur.lines.push({ op: "add", oldLine: null, newLine: newNo++, text: l.slice(1) }); }
      else if (l.charAt(0) === "-") { cur.lines.push({ op: "del", oldLine: oldNo++, newLine: null, text: l.slice(1) }); }
      else { cur.lines.push({ op: "same", oldLine: oldNo++, newLine: newNo++, text: l.charAt(0) === " " ? l.slice(1) : l }); }
    }
    var added = 0;
    var removed = 0;
    for (var k = 0; k < hunks.length; k++) {
      for (var n = 0; n < hunks[k].lines.length; n++) {
        var op = hunks[k].lines[n].op;
        if (op === "add") added++;
        else if (op === "del") removed++;
      }
    }
    return {
      hunks: hunks,
      added: added,
      removed: removed,
      summary: "+" + added + " / -" + removed,
      oldLabel: "",
      newLabel: "",
      family: "",
    } as unknown as DiffPayload;
  }

  function parseResult(block: any): DiffPayload | null {
    try {
    // A card payload written by this plugin's host half lives in the durable `tool/result` meta,
    // which is the only field a plugin can contribute to a shipped tool's card. Reading it FIRST is
    // what makes an `edit`, a `write` or a `bash` that touched a document draw a real diff instead
    // of nothing at all: the arguments of a shell command contain no diff to derive.
    var meta = block && block.meta;
    if (meta && typeof meta === "object") {
      if (meta.schema === "diffs.work/portable@1") {
        // A shell command can change several files; the card shows the first one and lists the rest.
        if (Array.isArray(meta.files) && meta.files.length > 0) {
          // Each entry names its file `path`; the card reads `name`. Returning the entry unchanged
          // left every title as the literal "diff" — the fallback the card uses when it has no
          // name — so a card for ts.before.ts said "diff".
          var entry = meta.files[0] as Record<string, unknown>;
          var named = { ...entry } as Record<string, unknown>;
          if (named.name === undefined && typeof named.path === "string") named.name = named.path;
          return named as unknown as DiffPayload;
        }
        if (Array.isArray(meta.hunks)) {
          // The single-file payload names its file `path` too (`cards.ts` writes `path: displayPath`).
          // Only the multi-file branch was mapping it, so an `edit` — the commonest card of all — was
          // still titled with the fallback string.
          var single = { ...(meta as Record<string, unknown>) } as Record<string, unknown>;
          if (single.name === undefined && typeof single.path === "string") single.name = single.path;
          return single as unknown as DiffPayload;
        }
      }
    }
    // The host may hand the tool result over already parsed. Reading only `block.content` meant a
    // real diff rendered as "两版内容一致": the payload was there, this function could not see it.
    var direct = block && (block.result || block.value || block.structuredContent);
    if (direct && typeof direct === "object") {
      // `portable@1` names the file `path`; the card reads `name`. Only the `meta.hunks` branch was
      // mapping it, so a `diff_compare` call — whose result reaches here already parsed — drew a
      // card titled with the literal "diff". Measured on the tool this plugin ships itself.
      var named = (function (v: any): DiffPayload {
        if (v && typeof v === "object" && v.name === undefined && typeof v.path === "string") {
          return { ...v, name: v.path } as DiffPayload;
        }
        return v as DiffPayload;
      });
      if (typeof direct.summary === "string" || Array.isArray(direct.hunks)) return named(direct);
      if (direct.result && typeof direct.result === "object" && Array.isArray(direct.result.hunks)) {
        return named(direct.result);
      }
    }
    var text = "";
    var content = block && block.content;
    // A tool that RETURNS an object — `diff_compare` does — has it placed in `content` as an object,
    // not as JSON text. This branch only understood strings and `{text}` parts, so the payload was
    // dropped and the card fell back to "diff" with no rows. Measured: content as an object produced
    // `name: "diff"`, the same payload as JSON produced the file name.
    if (content && typeof content === "object" && !Array.isArray(content)
      && typeof (content as Record<string, unknown>).text !== "string"
      && ((content as Record<string, unknown>).schema === "diffs.work/portable@1"
        || Array.isArray((content as Record<string, unknown>).hunks))) {
      var obj = { ...(content as Record<string, unknown>) };
      if (obj.name === undefined && typeof obj.path === "string") obj.name = obj.path;
      return obj as unknown as DiffPayload;
    }
    if (typeof content === "string") text = content;
    else if (content && typeof content === "object" && typeof content.text === "string") text = content.text;
    else if (Array.isArray(content)) {
      for (var i = 0; i < content.length; i++) {
        var part = content[i];
        if (!part || typeof part !== "object") continue;
        // A tool that RETURNS an object puts it in `text` as an object, not as JSON — `diff_compare`
        // does exactly that. Requiring a string here dropped the payload, so the card fell back to
        // "diff" with the rows still drawn from `meta` or nothing. Measured: `[{type:"text",
        // text:{…}}]` gave `name: "diff"`, the same object stringified gave the file name.
        var payloadish = (part as Record<string, unknown>);
        var candidate = payloadish.text;
        if (candidate && typeof candidate === "object"
          && (((candidate as Record<string, unknown>).schema === "diffs.work/portable@1")
            || Array.isArray((candidate as Record<string, unknown>).hunks))) {
          var obj = { ...(candidate as Record<string, unknown>) };
          if (obj.name === undefined && typeof obj.path === "string") obj.name = obj.path;
          return obj as unknown as DiffPayload;
        }
        if (typeof payloadish.text === "string") text += payloadish.text;
      }
    }
    if (!text) return null;
    // The host concatenates every text part, so `text` is the patch *and* the JSON result. Take the
    // JSON when there is one — it carries the summary and the semantic rows — and fall back to the
    // patch only when there is not. Parsing both is what drew every row twice.
    // A portable@1 result starts with `{"schema"`; other payloads start with `{` and carry
    // `name`/`added`/`hunks`. Both are JSON, so try the first brace either way.
    var start = text.indexOf('{"schema"');
    if (start < 0) start = text.indexOf("{");
    if (start >= 0) {
      try {
        return JSON.parse(text.slice(start));
      } catch (e) {
        /* a truncated payload: keep going */
      }
    }
    return parseUnified(text);
    } catch (e) {
      // A payload this function cannot read must not take the conversation row down; the caller
      // falls back to the generic row.
      return null;
    }
  }

  /**
   * The call's arguments, from the shape the host actually passes.
   *
   * `tool.call.toolview` hands a view `{ phase, block }`, and the block carries a *lazy* `args`
   * getter — not `argsRaw`, which never existed here. Reading `argsRaw` returned null every time,
   * so every edit card rendered `+0 -0` and "两版内容一致": the plugin fired, and then had nothing
   * to draw with. Both spellings are tried so a change on either side does not go silent again.
   */
  function argsOf(block: any): Record<string, unknown> | null {
    try {
      if (!block) return null;
      var a = block.args;
      if (typeof a === "function") a = a();
      if (a && typeof a === "object") return a as Record<string, unknown>;
      if (typeof a === "string") return JSON.parse(a);
      var raw = block.argsRaw;
      if (typeof raw === "string") return JSON.parse(raw);
      if (raw && typeof raw === "object") return raw as Record<string, unknown>;
      var call = block.call;
      if (call) {
        var ca = call.args;
        if (typeof ca === "function") ca = ca();
        if (ca && typeof ca === "object") return ca as Record<string, unknown>;
        if (typeof ca === "string") return JSON.parse(ca);
      }
    } catch (e) {
      /* a card without arguments is better than a card that throws */
    }
    return null;
  }

  function baseName(p: unknown): string {
    if (typeof p !== "string" || !p) return "";
    var parts = p.split(/[\\/]/);
    return parts[parts.length - 1] || p;
  }

  /**
   * Colour one line of code the way the website does.
   *
   * Returns React children: one span per token, so comments, strings and keywords are the same
   * colours the site uses because the tokenizer is the same file. Text is never changed — every
   * span concatenated in order is exactly the input line.
   *
   * A line that carries word-level segments is NOT coloured here: those segments already say what
   * changed, and colouring them again would fight the change marks for the reader's attention.
   * @param h - the host's createElement.
   * @param text - the line's text.
   * @param file - the file name, used to pick the language.
   * @param keyPrefix - a stable prefix for React keys.
   * @returns the line's children.
   */
  function colourLine(h: ReactLike["createElement"], text: string, file: string, keyPrefix: string): unknown {
    if (!text || !file) return text;
    var tokens: Array<{ text: string; kind: string | null }>;
    try {
      tokens = highlight(text, file).tokens;
    } catch {
      // A highlighter failure must never cost the reader the line itself.
      return text;
    }
    if (tokens.length <= 1) return text;
    return tokens.map(function (token, index) {
      return token.kind
        ? h("span", { key: keyPrefix + index, className: "dsw-hl-" + token.kind }, token.text)
        : token.text;
    });
  }

  /**
   * Whether a family is a document rather than source.
   * @param family - the payload's family, if it has one.
   * @returns true for Word, Excel, PowerPoint and PDF.
   */
  function isDocumentFamily(family: unknown): boolean {
    var name = String(family || "");
    return name === "docx" || name === "xlsx" || name === "pptx" || name === "pdf";
  }

  /** Normalise a tool result into the shape every view here uses. */
  /**
   * Every comparison one tool result carries.
   *
   * `parseResult` returns only the first entry of `meta.files`, so a command that rewrote two files
   * yielded one card. This returns all of them, each shaped as its own single-file payload.
   * @param block - the tool result.
   * @returns one record per comparison, in payload order.
   */
  function toDiffs(block: any): DiffRecord[] {
    var meta = block && block.meta;
    if (meta && typeof meta === "object" && meta.schema === "diffs.work/portable@1"
      && Array.isArray(meta.files) && meta.files.length > 1) {
      var out: DiffRecord[] = [];
      for (var i = 0; i < meta.files.length; i++) {
        var entry = meta.files[i] as Record<string, unknown>;
        var named = { ...entry } as Record<string, unknown>;
        if (named.name === undefined && typeof named.path === "string") named.name = named.path;
        // Drop `files` so `parseResult` takes the single-file branch for THIS entry.
        delete named.files;
        named.schema = "diffs.work/portable@1";
        out.push(toDiff({ ...block, meta: named }));
      }
      return out;
    }
    return [toDiff(block)];
  }

  function toDiff(block: any): DiffRecord {
    var data = parseResult(block);
    var args = argsOf(block) || {};
    var oldPath = String(args.old || args.oldPath || "");
    var newPath = String(args.new || args.newPath || "");
    // The path comes from the payload when there is one. A shell command has no `new` argument — the
    // file it changed is known only from the meta the host half wrote — so reading the arguments
    // alone left every bash-driven card titled with the literal "diff".
    // The payload may name the file `name` or `path` — `parseResult` maps one to the other on some
    // branches but not all, and a `diff_compare` result reaches here without `meta` because that tool
    // is the plugin's own and never goes through `shadow`. Reading both is what keeps this card from
    // being titled "diff" while its rows are perfectly fine.
    // `diff_compare` names its two sides `oldLabel` / `newLabel` and carries NO `path` — read from
    // the live page: `{"schema":…,"oldLabel":"/…/word.before.docx","newLabel":"/…/合同.docx"}` with
    // no `path` or `name` key at all. Every attempt to find a path there was looking for a field the
    // payload has never had, which is why the card kept saying "diff" with perfect rows.
    var payloadPath = "";
    if (data) {
      var dd = data as Record<string, any>;
      if (typeof dd.name === "string" && dd.name !== "") payloadPath = String(dd.name);
      else if (typeof dd.path === "string") payloadPath = String(dd.path);
      else if (typeof dd.newLabel === "string" && dd.newLabel !== "") payloadPath = String(dd.newLabel);
      else if (typeof dd.oldLabel === "string") payloadPath = String(dd.oldLabel);
    }
    var name = baseName(newPath || oldPath || payloadPath) || "diff";
    if (!data) {
      return {
        id: (block && block.callId) || name,
        name: name,
        oldPath: oldPath,
        newPath: newPath,
        family: guessFamily(name),
        hunks: [],
        added: 0,
        removed: 0,
        summary: "",
        pending: true,
      };
    }
    // The host half may return rows (hunks), the semantic kernel output (semantic)
    // or the AST output (ast). Normalise all three into rows the card can draw.
    var rows: DiffRow[] = [];
    // The payload's own hunk boundaries, kept. Flattening everything into one run of rows lost them:
    // a reader deep in a long comparison could not tell which part of the file they were in, and the
    // site's view shows `@@ … @@` at each boundary for exactly that reason. Each entry becomes its
    // own hunk so the split view can draw a separator between them.
    var cardHunks: Array<{ header: string; lines: DiffRow[] }> = [];
    // A portable@1 result carries both `hunks` (line-level) and `semantic.hunks` (entity-level)
    // for the same change. Drawing both is why every row appeared twice; prefer the richer one.
    var hasSemantic = !!(data.semantic && Array.isArray((data.semantic as any).hunks)) || data.updates != null || data.moves != null;
    if (!hasSemantic && Array.isArray(data.hunks)) {
      for (var hi = 0; hi < data.hunks.length; hi++) {
        var hk = data.hunks[hi];
        var lines = hk.lines || [];
        var hunkRows: DiffRow[] = [];
        for (var li = 0; li < lines.length; li++) {
          var ln = lines[li];
          var dr: DiffRow = {
            op: opOf(ln),
            oldLine: ln.oldLine == null ? ln.oldNo : ln.oldLine,
            newLine: ln.newLine == null ? ln.newNo : ln.newLine,
            text: ln.text || "",
            segments: ln.segments || null,
          };
          rows.push(dr);
          hunkRows.push(dr);
        }
        rows.push({ op: "same", oldLine: null, newLine: null, text: "" });
        cardHunks.push({ header: String(hk.header || ""), lines: hunkRows });
      }
    }
    var semantic = data.semantic || (data.updates != null || data.moves != null) ? data : null;
    if (semantic && Array.isArray(semantic.hunks)) {
      for (var si = 0; si < semantic.hunks.length; si++) {
        var sh = semantic.hunks[si];
        var shLines = sh.lines || [];
        for (var sj = 0; sj < shLines.length; sj++) {
          var sl = shLines[sj];
          rows.push({
            op: opOf(sl),
            oldLine: sl.oldNo == null ? sl.oldLine : sl.oldNo,
            newLine: sl.newNo == null ? sl.newLine : sl.newNo,
            text: sl.text || "",
            segments: sl.segments || null,
          });
        }
        rows.push({ op: "same", oldLine: null, newLine: null, text: "" });
      }
    }
    var ast = data.ast || (data.before && data.after && data.after.hunks) ? data : null;
    if (ast && ast.after && Array.isArray(ast.after.hunks)) {
      for (var ai = 0; ai < ast.after.hunks.length; ai++) {
        var ah = ast.after.hunks[ai];
        var rg: { start_row?: number; start_column?: number; end_row?: number; end_column?: number } = ah.range || {};
        rows.push({
          op: opOf({ op: ah.operation as DiffRow["op"] }),
          oldLine: rg.start_row == null ? null : rg.start_row + 1,
          newLine: rg.start_row == null ? null : rg.start_row + 1,
          text:
            (rg.start_row === rg.end_row
              ? "→ 列 " + ((rg.start_column ?? 0) + 1) + "–" + (rg.end_column ?? 0) + "  "
              : "") + (ah.text || ""),
          node: true,
        });
      }
    }
    // Several real hunks beat one synthetic block: the separators are what make a long comparison
    // navigable. One hunk (or none carried through) keeps the single-run shape it always had.
    var hunks = cardHunks.length > 1 ? cardHunks : [{ header: "", lines: rows }];
    return {
      id: (block && block.callId) || name + ":" + hunks.length,
      name: baseName(data.name || name),
      oldPath: data.oldPath || oldPath,
      newPath: data.newPath || newPath,
      family: data.family || guessFamily(name),
      hunks: hunks,
      // Count from the rows when the payload does not carry totals. `portable@1` puts `added` and
      // `removed` at the top level, but a tool result can arrive as hunks alone — and then the card
      // read `+0 -0` beside six real rows, which is what "两版内容一致" beside a changed file was.
      added: data.added || countOp(hunks, ["ins", "add"]),
      removed: data.removed || countOp(hunks, ["del", "delete"]),
      modified: data.updates || data.modified || 0,
      moved: data.moves || data.moved || 0,
      summary: data.summary || "",
      // The tool result carries the same comparison as OpenUI Lang; the card draws that when it
      // is present, so this surface and every other one render the same tree.
      openui: typeof data.openui === "string" ? data.openui : undefined,
      // The contract says `kind: "binary"`; reading `data.binary` made every docx/xlsx/pptx
      // card claim it had nothing to show, even when the result carried its revisions.
      // A document family is binary whatever the payload's `kind` says: a shell command's payload
      // nests one file per entry under `meta.files`, and those entries carry `family` but not
      // `kind`, so the flag never reached the card and Word rows were drawn as numbered source.
      binary: !!(data.binary || data.kind === "binary" || isDocumentFamily(data.family)),
      pending: false,
      // The block carries the turn it belongs to; the turn's tail uses it to find its cards.
      turn: typeof (block as any)?.turn === "number" ? (block as any).turn : undefined,
    };
  }

  function guessFamily(name: string): string {
    var ext = String(name).split(".").pop() ?? "";
    ext = ext.toLowerCase();
    if (["md", "markdown", "mdx"].indexOf(ext) >= 0) return "markdown";
    if (["xlsx", "xlsm", "docx", "pptx", "pdf"].indexOf(ext) >= 0) return ext;
    // Keep this list equal to the docs' language table: an extension missing here is rendered as
    // plain text, which for a Kotlin file looks like the tool does not support Kotlin at all.
    if (
      ("ts tsx mts cts js jsx mjs cjs py pyi pyw rs go java cs " +
        "c h cpp cc cxx hpp hh hxx kt kts scala swift lua rb php pl pm r dart " +
        "sh bash zsh sql vue toml yml yaml json css scss html htm xml").split(" ").indexOf(ext) >= 0
    ) return "code";
    return "text";
  }

  // ------------------------------------------------------------------- styles

  var CSS = [
    ".dsw-diffs-card{border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));border-radius:10px;overflow:hidden;font-size:12px}",
    ".dsw-diffs-head{display:flex;align-items:center;gap:8px;padding:6px 10px;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08));cursor:pointer;user-select:none}",
    ".dsw-diffs-name{font-family:var(--dsw-font-family-mono,ui-monospace,monospace);font-size:12px;color:var(--dsw-alias-label-primary,inherit)}",
    ".dsw-diffs-count{margin-left:auto;display:flex;gap:6px;align-items:center;color:var(--dsw-alias-label-secondary,#888);font-variant-numeric:tabular-nums}",
    ".dsw-diffs-add{color:var(--dsw-alias-state-success-primary,#22c55e)}",
    ".dsw-diffs-mod{color:var(--dsw-alias-state-warn-primary,#f59e0b)}",
    ".dsw-diffs-move{color:#a78bfa}",
    ".dsw-diffs-del{color:var(--dsw-alias-state-error-primary,#ef4444)}",
    // The card pins its own foreground instead of trusting the host's.
    //
    // `--dsw-text-color-primary` resolves to rgb(230,232,238) in this host while the card sits on a
    // WHITE panel, so every row was near-white on white: a created file was invisible, and the
    // earlier "band too pale" readings were chasing the wrong layer. A card that draws code needs a
    // foreground it can reason about.
    // The fallback is what a reader actually sees here: the host does not define this variable, so the
    // literal value is the colour. It was #e6e8ee — a near-white, correct for the site's dark panel
    // and about 1.1:1 on this card's white background. Measured: plain code rows resolved to
    // rgb(230,232,238) while the keyword beside them was a readable rgb(10,95,168), so a line read as
    // "one blue word and a ghost".
    // `--dsw-alias-label-primary` is the host's real foreground token and is REDEFINED under
    // `body[data-ds-dark-theme]`, so the card follows the theme instead of fighting it. The previous
    // name (`--dsw-text-color-primary`) does not exist in this host, which is why its fallback became
    // the literal colour — twice wrong in two different themes: #e6e8ee on white, then #1f2328 on the
    // dark panel.
    ".dsw-diffs-card{color:var(--dsw-alias-label-primary,#1f2328)}",
    ".dsw-2p,.dsw-diffs-line,.dsw-2p-txt{color:inherit}",
    // One scroller for both columns, so the shared vertical scrollbar keeps the sides level and a
    // long comparison never pushes the conversation off the screen. `overflow-x` is hidden here and
    // handled per column instead: a horizontal band under two columns scrolls them together.
    ".dsw-diffs-body{border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));max-height:min(70vh,560px);overflow:auto;color:var(--dsw-alias-label-primary,#1f2328)}",
    // The two headers stay pinned while the rows scroll: on a 200-row file, losing which side is
    // which is the first thing a reader cannot recover without scrolling back up.
    // The headers pin while rows scroll. They need an OPAQUE background of their own — over a
    // scrolling row, a translucent one reads as the white bar crossing the text that this shot
    // first showed. `--dsw-alias-bg-layer-1` is the host's panel surface and swaps with the theme.
    // The headers pin while rows scroll. They need an OPAQUE background of their own: over a
    // scrolling row, a translucent one reads as a bar with text bleeding through it. The card draws
    // on the host's panel surface, whose colour is only reachable per theme — the alias variable
    // resolves to nothing here (measured: transparent), so each theme names its own value.
    // Sticky headers need an opaque background of their own, or a scrolling row shows through. The
    // card draws on the host's panel surface, whose colour only exists per theme: the alias variable
    // resolves to nothing here (measured: transparent), so each theme names its own value.
    // `z-index` is left at auto on purpose — a stacking context above the rows would let the band
    // cover text it should never reach, and the rows below already paint over it in document order.
    // Sticky headers need an opaque background of their own, or a scrolling row shows through. The
    // card draws on the host's panel surface, whose colour only exists per theme: the alias variable
    // resolves to nothing here (measured: transparent), so each theme names its own value.
    ".dsw-2p .dsw-2p-head{position:sticky;top:0;z-index:1;background:#ffffff;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18))}",
    "body[data-ds-dark-theme] .dsw-2p .dsw-2p-head{background:#1c1c1f}",
    // Long runs of unchanged lines fold away, the way the site does it; a 300-line file should not
    // push the conversation off the screen.
    // The ruler: a 4px column of marks showing where the changes are, so a reader can tell whether
    // the thing they want is above or below without scrolling the whole comparison.
    // The ruler is a GRID item in the split view, not a flex child. `width` alone does not size a
    // grid item — without an explicit track it collapsed to 4px and stole the difference from the
    // `1fr` columns (measured: 377px instead of 381px), which pushed every long line into one extra
    // wrapped row and put the two sides out of step again.
    ".dsw-ruler{position:relative;width:4px;min-width:4px;max-width:4px;flex:none;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08))}",
    ".dsw-ruler-mark{position:absolute;left:0;right:0;height:2px;border-radius:1px}",
    ".dsw-ruler-mark.add{background:var(--dsw-alias-state-success-primary,#22c55e)}",
    ".dsw-ruler-mark.del{background:var(--dsw-alias-state-error-primary,#ef4444)}",
    ".dsw-ruler-mark.mod{background:var(--dsw-alias-state-warn-primary,#f59e0b)}",
    ".dsw-ruler-mark.move{background:#a78bfa}",
    ".dsw-ruler-window{position:absolute;left:0;right:0;background:var(--dsw-alias-label-primary,rgba(127,127,127,.6));opacity:.2;border-radius:1px;pointer-events:none}",
    ".dsw-diffs-body:focus{outline:2px solid var(--dsw-alias-brand-primary,#3b82f6);outline-offset:-2px}",
    ".dsw-diffs-card [data-change]{scroll-margin-top:24px}",
        // Three columns when the ruler is present (4px + the two panes), two otherwise: a grid with a
    // fixed track count would push the ruler onto a row of its own.
    // The CARD is the container, not the grid: `@container` measures an ancestor, so putting the
    // type on the grid itself made the query below match nothing (measured: a 300px card kept two
    // 147px columns).
    ".dsw-diffs-card{container-type:inline-size;container-name:dsw-diff}",
    // Two content columns plus a gutter that is NOT a track: the ruler spans every row in its own
    // named column. Making it a third `1fr` neighbour put it inside the first pair's row, so the
    // first row was 4px wide and its line wrapped into a 980px stack — which then pushed every
    // following row out of step with its partner. A spanning item cannot do that to a track width.
    ".dsw-2p{display:grid;grid-template-columns:[ruler] 4px [old] 1fr [new] 1fr;gap:0;font-family:var(--dsw-font-family-mono,ui-monospace,monospace)}",
    ".dsw-2p .dsw-ruler{grid-column:ruler;grid-row:1 / -1}",
    ".dsw-2p .dsw-2p-head:first-of-type,.dsw-2p .dsw-2p-row-l{grid-column:old}",
    ".dsw-2p .dsw-2p-head:last-of-type,.dsw-2p .dsw-2p-row-r{grid-column:new}",
    // The hunk separator spans BOTH columns as one grid item. Drawn as a half-row inside each
    // column it looked fine and broke the pairing: the left column's separator is one line tall
    // and the right's is another, so every row after the first hunk sat opposite a different row —
    // measured on pricing.ts, `return Math.round(total)` lined up with nothing at all. A spanned
    // item cannot do that: there is exactly one separator row in the grid.
    // A separator is its own full-width row. Left to auto-placement it took one cell of the next
    // pair's row and shifted every following line out of step — the same class of bug as drawing
    // it twice at different heights.
    ".dsw-2p-gap{grid-column:1 / -1;grid-row:auto;padding:2px 10px;color:var(--dsw-color-keyword,#8ecdf5);font-size:11.5px;font-family:var(--dsw-font-family-mono,ui-monospace,monospace);background:rgba(127,127,127,.07);border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18));border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18))}",
    "body[data-ds-dark-theme] .dsw-2p-gap{color:#7fd0ff;background:rgba(127,127,127,.12)}",
    // A fold spans the same way, for the same reason. Its label goes on the left so the text has
    // room; the right side stays empty rather than repeating the count.
    ".dsw-fold--span{grid-column:1 / -1;display:flex}",
    // A card narrower than ~420px cannot hold two code columns: every line wraps into a stack of
    // fragments (measured at 300px: `export function applyTax(value: number)` became six lines) and
    // the comparison stops being readable. Below that width the panes take turns down the page
    // instead of side by side — the same content, laid out for the space there is.
    // A narrow card stacks its panes. Written with a media query on the VIEWPORT, not a container
    // query: `@container` was tried first and did not fire here even with the container declared and
    // the rule ordered after the base one (measured at a 300px card: still two 149px columns). The
    // viewport is the width a reader can do something about anyway — they resize the window, not
    // the card — so a side panel or a narrow window is exactly when this should apply.
    // The selector inside carries `:not(:has(…))` — the same shape as the two-column rule below,
    // which is more specific than a bare `.dsw-2p` and therefore won the cascade. Measured in a
    // 600px iframe with this sheet injected: the query matched, both rules applied, and the grid
    // stayed at 291px 291px. The stacking rule has to match that specificity to take effect.
    // A narrow card stacks its panes down the page: every left row first, then every right one.
    // With the flat grid that is a placement change, not a column change — `auto-flow: row dense`
    // would interleave them again, so the stack assigns each side its own track explicitly.
    "@media (max-width: 760px){.dsw-2p{grid-template-columns:[ruler] 4px [old] 1fr !important}.dsw-2p .dsw-2p-row-l,.dsw-2p .dsw-2p-row-r,.dsw-2p .dsw-2p-head,.dsw-2p .dsw-2p-gap,.dsw-2p .dsw-fold--span{grid-column:old !important}.dsw-2p .dsw-2p-row-r{border-top:1px dashed var(--dsw-alias-border-l2,rgba(127,127,127,.18))}}",
    ".dsw-2p:not(:has(.dsw-ruler)){grid-template-columns:[ruler] 0 [old] 1fr [new] 1fr}",
    // The gutter between the two columns belongs to the LEFT cells now that rows are grid items:
    // a wrapper column no longer exists to carry it.
    // The two cells of a pair are ONE grid row: they share its height and its top edge, which is
    // what makes the eye travel straight across. `align-items: start` keeps a short side from
    // being stretched into a tall empty band.
    ".dsw-2p-row-l{min-width:0;align-self:start;border-right:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18))}",
    ".dsw-2p-row-r{min-width:0;align-self:start}",
    ".dsw-2p-head{padding:2px 10px;color:var(--dsw-alias-label-tertiary,#888);font-size:11px}",
    // The side cell holds a number and one line of text. Without `min-width:0` the flex item's base
    // size is its content — a long unbreakable word then pushes the pair wider than the column, the
    // browser wraps it into two lines, and the row grows to 40px while its partner stays at 20: the
    // sides drift apart from that row down. `overflow-wrap` (not `break-all`) keeps Latin words whole.
    // The gutter is a fixed column and the text takes the rest. `flex:1` alone gives the text item a
    // base size of its content, so a line wider than the cell pushed past the border instead of
    // wrapping (measured: 414px of text in a 316px cell, overflowing into the neighbour's column —
    // which is what made the two sides look like they had drifted apart). Basis 0 makes the cell's
    // own share the only thing that sizes it, and `pre-wrap` then breaks at a space as usual.
    ".dsw-2p-side{display:flex;gap:6px;padding:0 8px;min-width:0;white-space:pre-wrap}",
    ".dsw-2p-side > .dsw-diffs-ln{flex:0 0 auto}",
    ".dsw-2p-side > .dsw-2p-txt{flex:1 1 0;min-width:0;overflow:hidden}",
    ".dsw-2p-blank{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.05))}",
    // The band is deliberately light: it marks WHERE the change is, not what colour the code is.
    // At 22% it competed with the syntax colours and a whole added file read as washed out —
    // measured on a 15-row creation, where every token was a pastel on a pastel.
    // The tinted band must not touch the text colour.
    //
    // Measured cause of "the new file is invisible": the band inherited a near-white foreground
    // (`--dsw-text-color-primary` resolves to rgb(230,232,238) in this host) onto a pale green
    // panel — about 1.1:1. The card had been trusting a variable that means a different thing on
    // each surface. The band is now a background only, and the text keeps whatever the row uses.
    ".dsw-2p-side.add,.dsw-2p-side.del{background:transparent}",
    ".dsw-2p-row-r.dsw-2p-pad{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 10%,transparent)}",
    ".dsw-2p-row-l.dsw-2p-rem{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 10%,transparent)}",
    // The site tints the TEXT of a changed line, not only its background (`text-emerald-400` /
    // `text-red-400` in `HunkView`). Without that, a one-line change reads as "somewhere in this
    // band" rather than "this line" — the single biggest difference in how the two look.
    // Body text keeps the readable foreground; only the add/delete MARKER is tinted. Tinting the
    // whole line on a tinted background made a new file unreadable — a pale green on pale green,
    // measured on a 15-row creation where every line was near-invisible. The site tints the text
    // too, but on a much darker panel; matching it here would have copied the rule and lost the
    // reason.
    ".dsw-2p-side.add .dsw-diffs-mark{color:var(--dsw-alias-state-success-primary,#1a7f37)}",
    ".dsw-2p-side.del .dsw-diffs-mark{color:var(--dsw-alias-state-error-primary,#cf222e)}",
    ".dsw-diffs-line.add .dsw-diffs-mark{color:var(--dsw-alias-state-success-primary,#1a7f37)}",
    ".dsw-diffs-line.del .dsw-diffs-mark{color:var(--dsw-alias-state-error-primary,#cf222e)}",
    ".dsw-2p-side.mod{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#f59e0b) 14%,transparent)}",
    // `flex-basis: 0` is the whole difference between a wrapping line and a collapsed one. With
    // `flex:1` (basis auto) a long unbreakable word sets the item's base size, the container cannot
    // shrink below it, and the browser ends up giving the text zero width — every character on its
    // own line, a 980px-tall row. Basis 0 makes the share of the row the ONLY thing that sizes it,
    // so the text wraps inside the width it was given.
    ".dsw-2p-txt{flex:1 1 0;min-width:0}",
    ".dsw-toggle{font:inherit;color:var(--dsw-alias-label-secondary,#888);background:none;border:0;cursor:pointer;padding:2px 6px}",
    ".dsw-toggle:hover{color:var(--dsw-alias-label-primary,inherit)}",
    ".dsw-fold{display:flex;align-items:center;gap:8px;padding:2px 10px;color:var(--dsw-alias-label-tertiary,#888);background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.06));cursor:pointer;font-size:11px;user-select:none}",
    ".dsw-fold:hover{color:var(--dsw-alias-label-primary,inherit)}",
    ".dsw-diffs-hunk{padding:2px 0;border-bottom:1px dashed var(--dsw-alias-border-l2,rgba(127,127,127,.18))}",
    ".dsw-diffs-hunk:last-child{border-bottom:0}",
    // The site pins the hunk header while its rows scroll (`sticky left-0 bg-panel-2/80`), so a
    // reader deep in a long comparison still knows which hunk they are in. The card scrolls in
    // `.dsw-diffs-body`, which is the sticky container here.
    ".dsw-diffs-hunkhead{position:sticky;top:0;z-index:1;padding:2px 10px;color:var(--dsw-color-keyword,#8ecdf5);font-size:11.5px;background:var(--dsw-alias-bg-layer-1,#2a2a2e);border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.18))}",
    // Metrics taken from the site's diff view (`hunk-view.tsx`): 12.5px / line-height 1.6 for the
    // code, 11px for the line numbers, `py-[1px]` per row. Without them the card inherited the
    // host's chat typography and read as a different widget even with the same colours.
    // Metrics come from `diff-metrics.ts`, the same numbers the site's rows use.
    ".dsw-diffs-line{display:flex;gap:8px;" + rowCss() + "font-family:var(--dsw-font-family-mono,ui-monospace,monospace);white-space:pre-wrap;word-break:break-word}",
    // A document row: prose typography, no gutter, and the change colour on the paragraph itself.
    ".dsw-doc-line{gap:6px;padding:2px 12px;font-family:var(--dsw-font-family,inherit);font-size:13px;line-height:1.7;white-space:pre-wrap}",
    ".dsw-doc-line .dsw-diffs-mark{width:10px;flex:none}",
        ".dsw-diffs-ln{" + numberCss() + "flex:none;text-align:right;color:var(--dsw-alias-label-tertiary,#9aa4b2);user-select:none}",
    // `flex-shrink` must be allowed to reach zero (`min-width:0`) AND the container must not force
    // a single column of characters: with `display:flex` inherited from `.dsw-diffs-txt` and no
    // wrapping, one keyword span became 8px wide and 980px tall — every character on its own line.
    // The split view's text is an ordinary inline run with pre-wrap, nothing more.
    ".dsw-2p-txt{flex:1 1 auto;min-width:0;display:block;font-size:12.5px;line-height:1.6;white-space:pre-wrap;overflow-wrap:break-word}",
    // A document's rows are prose, not source: the reader is checking a sentence, not scanning a
    // column of code, and a monospace 12.5px paragraph reads as broken markup.
    // A document row needs its own foreground for the same reason a code row does: the host's
    // `--dsw-text-color-primary` resolves to a near-white value here, and measured on a Word card
    // the paragraph was a faint orange smear on a white panel — present, laid out, unreadable.
    // `inherit` was the mistake: it inherited the unreadable colour.
    ".dsw-2p.dsw-2p--doc .dsw-2p-txt{font-family:var(--dsw-font-family,inherit);font-size:13px;line-height:1.7;color:var(--dsw-alias-label-primary,#1f2328)}",
    ".dsw-2p.dsw-2p--doc .dsw-diffs-ln{color:var(--dsw-alias-label-tertiary,#6b7280)}",
    ".dsw-doc-line{gap:6px;padding:2px 12px;font-family:var(--dsw-font-family,inherit);font-size:13px;line-height:1.7;white-space:pre-wrap}",
    // The unified view's text cell holds a marker plus the line, so it lays its two children out
    // in a row. A long word must WRAP inside that child, never shrink the child to zero: as a flex
    // item with `min-width:0` and no basis, one 56-character keyword collapsed to 8px and printed
    // every character on its own line (measured: a 980px-tall first row in the side-by-side card).
    ".dsw-diffs-txt{flex:1 1 auto;min-width:0;display:block;white-space:pre-wrap;overflow-wrap:break-word}",
    ".dsw-diffs-mark{flex:none;width:10px;color:var(--dsw-alias-label-tertiary,#888);user-select:none}",
    // Token colours from the site's highlighter (`highlight.ts` emits these three kinds). They are
    // muted on purpose: a diff row already carries a background for add/delete, and saturated
    // syntax colour on top of it makes the change harder to find, not easier.
    // The colours come from `token-colours.ts`, the same table the site reads, so a change there
    // reaches both surfaces instead of one.
    ".dsw-hl-comment{" + tokenDeclaration("comment") + "}",
    ".dsw-hl-string{" + tokenDeclaration("string") + "}",
    ".dsw-hl-keyword{" + tokenDeclaration("keyword") + "}",
    // The host swaps the panel to a dark background with this attribute; the light hues are then
    // nearly invisible on it (measured: keyword rgb(10,95,168) on #151517).
    "body[data-ds-dark-theme] .dsw-hl-string{" + (darkTokenDeclaration("string") || "color:inherit") + "}",
    "body[data-ds-dark-theme] .dsw-hl-keyword{" + (darkTokenDeclaration("keyword") || "color:inherit") + "}",
        ".dsw-seg-ins{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 32%,transparent);border-radius:2px}",
    ".dsw-seg-del{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 32%,transparent);border-radius:2px;text-decoration:line-through}",
    ".dsw-seg-strong{font-weight:600}",
    ".dsw-diffs-line.add{background:color-mix(in srgb,var(--dsw-alias-state-success-primary,#22c55e) 10%,transparent)}",
    ".dsw-diffs-line.del{background:color-mix(in srgb,var(--dsw-alias-state-error-primary,#ef4444) 10%,transparent)}",
    ".dsw-diffs-line.mod{background:color-mix(in srgb,var(--dsw-alias-state-warn-primary,#f59e0b) 12%,transparent)}",
    ".dsw-diffs-line.move{background:color-mix(in srgb,var(--dsw-color-info,#8b5cf6) 12%,transparent)}",
    ".dsw-diffs-foot{display:flex;gap:10px;align-items:center;padding:5px 10px;border-top:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));color:var(--dsw-alias-label-secondary,#888)}",
    ".dsw-diffs-link{margin-left:auto;color:var(--dsw-alias-brand-primary,#3b82f6);cursor:pointer;text-decoration:none}",
    ".dsw-diffs-link--off{color:var(--dsw-alias-label-tertiary,#8b949e);cursor:default}",
    ".dsw-diffs-list{position:fixed;right:16px;bottom:64px;width:420px;max-height:min(70vh,620px);display:flex;flex-direction:column;background:var(--dsw-alias-bg-layer-1,#fff);border:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.28));border-radius:12px;box-shadow:0 12px 32px rgba(0,0,0,.18);z-index:60;overflow:hidden}",
    ".dsw-diffs-listhead{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.24));font-weight:600}",
    ".dsw-diffs-close{margin-left:auto;cursor:pointer;color:var(--dsw-alias-label-secondary,#888)}",
    ".dsw-diffs-items{overflow:auto;flex:1}",
    ".dsw-diffs-item{border-bottom:1px solid var(--dsw-alias-border-l2,rgba(127,127,127,.16))}",
    ".dsw-diffs-row{display:flex;align-items:center;gap:8px;padding:6px 12px;cursor:pointer}",
    ".dsw-oui-card{padding:8px 12px}",
    ".dsw-oui-title{font-weight:500;font-size:13px}",
    ".dsw-oui-sub{font-size:11.5px;opacity:.7;margin-bottom:6px}",
    ".dsw-oui-text{margin:0 0 4px;font-size:12.5px;line-height:1.6;white-space:pre-wrap}",
    ".dsw-oui-heading{font-weight:500;font-size:13px;margin:6px 0 4px}",
    ".dsw-oui-note{border:1px solid rgba(56,189,248,.4);background:rgba(56,189,248,.08);border-radius:4px;padding:4px 8px;font-size:12px;margin-bottom:4px}",
    ".dsw-oui-success{border-color:rgba(52,211,153,.4);background:rgba(52,211,153,.08)}",
    ".dsw-oui-table{width:100%;border-collapse:collapse;font-size:12px}",
    ".dsw-oui-table th{text-align:left;font-weight:400;opacity:.6;padding:4px 8px;border-bottom:1px solid rgba(255,255,255,.12)}",
    ".dsw-oui-table td{padding:4px 8px;border-bottom:1px solid rgba(255,255,255,.06);vertical-align:top}",
    ".dsw-oui-ins{color:#34d399}",
    ".dsw-oui-del{color:#f87171}",
    ".dsw-diffs-raw{white-space:pre-wrap;font-size:11.5px;padding:8px 12px}",
    ".dsw-diffs-row:hover{background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.08))}",
    ".dsw-diffs-empty{padding:20px 12px;text-align:center;color:var(--dsw-alias-label-tertiary,#999)}",
    ".dsw-diffs-ops{display:flex;gap:4px;margin-left:auto;font-variant-numeric:tabular-nums}",
    ".dsw-diffs-dock{display:flex;align-items:center;gap:8px;padding:4px 10px;font-size:12px;color:var(--dsw-alias-label-secondary,#888)}",
    ".dsw-diffs-dot{width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-state-success-primary,#22c55e)}",
    ".dsw-diffs-dot.off{background:var(--dsw-alias-label-tertiary,#bbb)}",
    ".dsw-diffs-btn{border:0;background:var(--dsw-alias-bg-layer-2,rgba(127,127,127,.12));color:inherit;border-radius:6px;padding:2px 8px;cursor:pointer;font-size:12px}",
  ].join("");

  function ensureStyle(doc: Document): HTMLStyleElement {
    // Idempotent: install once per document. Without the lookup every call appended another copy —
    // measured at 123 identical <style> tags on one page — and the plugin's lifetime cleanup then
    // removed only the last of them.
    var existing = doc.querySelector ? doc.querySelector('style[data-plugin="' + ID + '"]') : null;
    if (existing) return existing as HTMLStyleElement;
    var el = doc.createElement("style");
    el.setAttribute("data-plugin", ID);
    el.textContent = CSS;
    doc.head.appendChild(el);
    return el;
  }

  // ------------------------------------------------------------------- render

  /**
   * OpenUI Lang v0.1, the subset a comparison produces.
   *
   * Duplicated from packages/diff-ui on purpose: the client bundle shares React with the host, so
   * importing that package would ship a second React. This is ~60 lines of pure functions.
   */
  /**
   * One line of a comparison as the card draws it.
   *
   * The renderer works with a normalised line rather than the wire shape: an
   * operation, the two line numbers, its text, and — for a changed row — the
   * word-level segments the kernel produced.
   */
  interface DiffLine {
    op: string;
    oldLine?: number | null;
    newLine?: number | null;
    text?: string;
    segments?: Array<{ op: string; text: string }> | null;
  }

  /**
   * One parsed OpenUI statement.
   *
   * The shape the small parser below builds: the component name, its props,
   * its child nodes, and either `items` (an array argument) or `value` (a
   * scalar one).
   */
  interface OuiNode {
    type: string;
    props: Record<string, unknown>;
    children: OuiNode[];
    items?: unknown[];
    value?: string;
  }

  function splitTop(src: string): string[] {
    var out: string[] = [], depth = 0, quote = null, cur = "";
    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (quote) { cur += ch; if (ch === quote && src[i - 1] !== "\\") quote = null; continue; }
      if (ch === '"' || ch === "'") { quote = ch; cur += ch; }
      else if ("[({".indexOf(ch) >= 0) { depth++; cur += ch; }
      else if ("])}".indexOf(ch) >= 0) { depth--; cur += ch; }
      else if (ch === "," && depth === 0) { out.push(cur.trim()); cur = ""; }
      else cur += ch;
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  }

  function ouiLiteral(src: string, vars: Record<string, unknown>): unknown {
    var t = src.trim();
    if (t.length > 1 && (t[0] === '"' || t[0] === "'") && t[t.length - 1] === t[0]) {
      try { return JSON.parse(t[0] === '"' ? t : '"' + t.slice(1, -1).replace(/"/g, '\\"') + '"'); }
      catch (e) { return t.slice(1, -1); }
    }
    if (t === "true") return true;
    if (t === "false") return false;
    if (t === "null") return null;
    if (/^-?\d+(\.\d+)?$/.test(t)) return Number(t);
    if (t[0] === "[" && t[t.length - 1] === "]") {
      return splitTop(t.slice(1, -1)).map(function (x) { return ouiLiteral(x, vars); });
    }
    if (t[0] === "{" && t[t.length - 1] === "}") {
      var props: Record<string, unknown> = {};
      splitTop(t.slice(1, -1)).forEach(function (pair) {
        var i = pair.indexOf(":");
        if (i < 0) return;
        props[pair.slice(0, i).trim().replace(/^["']|["']$/g, "")] = ouiLiteral(pair.slice(i + 1), vars);
      });
      return props;
    }
    if (vars[t]) return vars[t];
    var m = /^([A-Z][A-Za-z]*)\(([\s\S]*)\)$/.exec(t);
    if (m) return ouiCall(m[1], m[2], vars);
    return t;
  }

  function ouiCall(name: string, argsSrc: string, vars: Record<string, unknown>): OuiNode {
    var node: OuiNode = { type: name, props: {}, children: [] };
    splitTop(argsSrc).map(function (a) { return ouiLiteral(a, vars); }).forEach(function (a) {
      if (Array.isArray(a)) {
        if (a.length && a.every(function (x) { return x && typeof x === "object" && "type" in x; })) {
          node.children = node.children.concat(a as OuiNode[]);
        } else node.items = a as unknown[];
      } else if (a && typeof a === "object") {
        for (var k in a as Record<string, unknown>) node.props[k] = (a as Record<string, unknown>)[k];
      } else if (typeof a === "string") node.value = a;
    });
    return node;
  }

  function ouiStatements(src: string): string[] {
    var out: string[] = [], depth = 0, quote: string | null = null, cur = "";
    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (quote) { cur += ch; if (ch === quote) quote = null; continue; }
      if (ch === '"' || ch === "'") quote = ch;
      else if ("[({".indexOf(ch) >= 0) depth++;
      else if (")]}".indexOf(ch) >= 0) depth--;
      if (ch === "\n" && depth === 0) { if (cur.trim()) out.push(cur); cur = ""; continue; }
      cur += ch;
    }
    if (cur.trim()) out.push(cur);
    return out;
  }

  /** Parse OpenUI Lang source into a node tree; throws when there is no card. */
  function parseOpenUI(src: string): OuiNode {
    var vars: Record<string, OuiNode> = {}, last: OuiNode | null = null;
    ouiStatements(String(src)).forEach(function (raw) {
      var m = /^\s*([A-Za-z_]\w*)\s*=\s*([A-Z][A-Za-z]*)\(([\s\S]*)\)\s*;?\s*$/.exec(raw);
      if (!m) return;
      var node = ouiCall(m[2], m[3], vars);
      vars[m[1]] = node;
      last = node;
    });
    if (vars.root) return vars.root;
    if (!last) throw new Error("openui: no card");
    return last;
  }

  /** How many rows of these ops the hunks contain. */
  function countOp(hunks: any[], ops: string[]): number {
    var n = 0;
    for (var i = 0; i < (hunks || []).length; i++) {
      var lines = (hunks[i] && hunks[i].lines) || [];
      for (var j = 0; j < lines.length; j++) {
        var op = lines[j] && (lines[j].op || lines[j].kind);
        if (ops.indexOf(String(op)) >= 0) n += 1;
      }
    }
    return n;
  }

  /** Filled in by `register`, where the card components live; read through `__internals`. */
  var internals: { render?: (d: any) => any; turnTail?: (props: any) => any; recordCard?: (d: any) => void } = {};

  function register(React: ReactLike, ctx: SlotContext): void {
    var h = React.createElement;

    /**
     * Draw the OpenUI tree a comparison was described as.
     *
     * The card had been reading `diff.openui` and rendering through a function that no longer
     * existed — a reference the bundler accepted and the runtime did not. The whole card vanished,
     * which is what "参考组件错误" looks like from the outside: the throw blanks the slot entry.
     */
    function OpenUICard(props: { source: string }): unknown {
      var tree: any;
      try {
        tree = parseOpenUI(props.source);
      } catch (e) {
        return h("pre", { className: "dsw-diffs-raw" }, props.source);
      }
      function node(n: any, key: any): unknown {
        try {
          return nodeInner(n, key);
        } catch (e) {
          return h("div", { key: key, className: "dsw-oui-unknown" }, "oui error: " + String(e).slice(0, 150));
        }
      }
      function nodeInner(n: any, key: any): unknown {
        if (!n) return null;
        var kids = (n.children || []).map(function (c: any, i: number) { return node(c, i); });
        if (n.type === "Card") {
          return h("div", { key: key, className: "dsw-oui-card" },
            n.props.title ? h("div", { className: "dsw-oui-title" }, String(n.props.title)) : null,
            n.props.subtitle ? h("div", { className: "dsw-oui-sub" }, String(n.props.subtitle)) : null,
            kids);
        }
        if (n.type === "Text") return h("p", { key: key, className: "dsw-oui-text" }, String(n.value || ""));
        if (n.type === "Heading") return h("div", { key: key, className: "dsw-oui-heading" }, String(n.value || ""));
        if (n.type === "Note") {
          return h("div", { key: key, className: "dsw-oui-note dsw-oui-" + String(n.props.tone || "info") }, String(n.value || ""));
        }
        if (n.type === "Divider") return h("hr", { key: key, className: "dsw-oui-hr" });
        if (n.type === "Badge") return h("span", { key: key, className: "dsw-oui-badge" }, String(n.value || ""));
        if (n.type === "Table") {
          var cols = Array.isArray(n.props.columns) ? n.props.columns : [];
          var rows = Array.isArray(n.items) ? n.items : [];
          return h("table", { key: key, className: "dsw-oui-table" },
            cols.length ? h("thead", null, h("tr", null, cols.map(function (c: any, i: number) { return h("th", { key: i }, String(c)); }))) : null,
            h("tbody", null, rows.map(function (r: any, i: number) {
              var cells = Array.isArray(r) ? r : [r];
              return h("tr", { key: i }, cells.map(function (cell: any, j: number) {
                var s = String(cell);
                var cls = s === "新增" ? "dsw-oui-ins" : s === "删除" ? "dsw-oui-del" : "";
                return h("td", { key: j, className: cls }, s);
              }));
            })));
        }
        if (kids.length) return h("div", { key: key }, kids);
        return h("div", { key: key, className: "dsw-oui-unknown" }, "[" + n.type + "]");
      }
      return node(tree, "root");
    }


    /**
     * The comparison cards for one closing turn, drawn at the END of the message.
     *
     * `tool.call.toolview` renders inside the collapsed "N 次工具调用" disclosure, so the card a
     * reader wants is one click away and the host's own "已编辑 N 个文件" row sits in its place.
     * `conversation.chat.turnTail` is an additive seat mounted after the turn's prose, which is
     * where a diff belongs.
     *
     * The nodes are read from the chat's own turn index rather than from the record store: a
     * `tool-result` node carries no `turn` field (measured — `ToolResultNode` has `seq`, `turn` is
     * on the turn-end node), so the record store could not say which turn a card belonged to.
     * @param props - the seat's owner currency plus the standard hooks.
     * @returns the turn's comparison cards, or null when it changed nothing this build can show.
     */
    /**
     * The comparison cards for one closing turn, drawn at the END of the message.
     *
     * `tool.call.toolview` renders inside the collapsed "N 次工具调用" disclosure, so the card a
     * reader wants is one click away while the host's own "已编辑 N 个文件" row holds the visible
     * place. `conversation.chat.turnTail` is an additive seat mounted after the turn's prose.
     *
     * Ownership is by turn, and the turn has to come from the seat: a `tool-result` node carries
     * `seq` but no `turn` (measured), so a card cannot know its turn when it renders. The seat
     * knows it, so the first time it draws it CLAIMS every card that has not been claimed yet.
     * Cards render before the tail (they are higher in the tree), so "unclaimed at tail time" is
     * exactly "produced by this turn".
     */
    // NOT REGISTERED any more. The seat would put the card after the prose, in the open, which is
    // where a reader expects it — but it owns `{ turn, seq, openFile }` and nothing else: the turn's
    // `turn-process` data carries counts (toolCallCount, messageCount), not the calls, and
    // `useSession` exposes no event stream to look them up. An always-null registration bought
    // nothing, so it is gone. Measured with it removed: one edit still draws one card.
    function TurnTail(props: { turn?: { turn?: number }; sessionId?: string }): unknown {
      var turn = props && props.turn && typeof (props.turn as any).turn === "number" ? (props.turn as any).turn : undefined;
      if (turn === undefined) return null;
      // The conversation AND the turn, together.
      //
      // For many rounds this file claimed the seat supplied no conversation id and six ownership
      // schemes were tried against that absence — turn number, a recency window, the tail's seq, a
      // monotonic watermark, filename de-duplication, a per-instance key. All six failed, in both
      // directions: a new turn could adopt a history card, or lose its own.
      //
      // The id was there the whole time: `sessionId` is a standard slot prop, and the omission here
      // was a narrow TypeScript signature that never declared it. Measured:
      //   { sessionId: "session-0fc78de2-…", turn, seq, openFile, … }
      // With it, ownership is simply the pair — no heuristics.
      // `sessionId` is a standard prop in DSH 0.1.6 and NOT passed by 0.2.2's tail, which supplies
      // only `{ turn, seq, openFile }`. Returning null without it is what made the desktop card
      // permanently empty: the running app reports release 0.2.2-rc.5, and its bundle contains
      //   renderSlot(`conversation.chat.turnTail`, { turn, seq: …, openFile })
      // — no sessionId at all. So the identity falls back to the closing `seq`, which exists in both
      // versions and is unique per turn within a page.
      // The turn's own tool results, read straight from the chat snapshot.
      //
      // Flat iteration of `locations.getTurn(turn)` shows system-prompt / user / turn-process /
      // context nodes and appears to hold no tool results — which is why several rounds concluded
      // the payload was unreachable from this seat. It is reachable: a `tool-call` node carries the
      // result in its `root` field (`root.kind === "tool-result"`). Reading it here means a multi-file
      // command's `meta.files` is available without the collapsed tool view ever mounting.
      var fromChat: DiffRecord[] = [];
      try {
        var chat = (props as any).useChat(function (st: any) { return st; });
        var keys = chat && chat.locations ? (chat.locations.getTurn(turn) || []) : [];
        var seenCall: Record<string, boolean> = {};
        for (var ki = 0; ki < keys.length; ki++) {
          var nd = chat.nodes && chat.nodes.get ? chat.nodes.get(keys[ki]) : undefined;
          var dat = nd && nd.data;
          if (!dat) continue;
          if (nd.kind !== "tool-call" && dat.kind !== "tool-call") continue;
          var root = dat.root;
          if (!root || root.kind !== "tool-result") continue;
          var cid = String(root.callId || dat.callId || keys[ki]);
          if (seenCall[cid] === true) continue;
          seenCall[cid] = true;
          var many = toDiffs(root);
          for (var mi = 0; mi < many.length; mi++) {
            // A result still being compared has no payload yet; drawing it produced a stray
            // "+0 -0 / 两版内容一致" card beside two correct ones (measured).
            if (many[mi].pending) continue;
            if (!many[mi].hunks || many[mi].hunks.length === 0) continue;
            // A comparison with no rows at all says nothing a reader can use, and it appeared twice
            // in a four-file command (t4.docx carried both a "+0 -0" and a real "+1 -1" record).
            // The real one is drawn; the empty one is not.
            var addedN = Number(many[mi].added || 0);
            var removedN = Number(many[mi].removed || 0);
            var modifiedN = Number((many[mi] as any).modified || 0);
            if (addedN + removedN + modifiedN === 0) continue;
            fromChat.push(many[mi]);
          }
        }
      } catch { /* a snapshot that throws must not take the row down */ }
      var sessionId = props && typeof props.sessionId === "string" ? props.sessionId : "";
      // `seq` fallback, kept as insurance.
      //
      // CORRECTION: this comment used to say 0.2.2 "passes no sessionId". Reading the DESKTOP's own
      // slot catalog (cordis_inspect_query → Slots) shows `sessionId: SessionId` in `standardProps`
      // there too — `ownerProps` and `standardProps` are two separate injections, and only the first
      // lists `{ turn, seq, openFile }`. So both hosts supply it.
      //
      // That matches the audit: deleting this line left all 29 tests passing and the web app still
      // drew its card, because the `fromChat` path never consults `ownerKey` and the store path
      // claims unclaimed records before comparing.
      //
      // Kept because the cost is one line and the alternative is a guess about a host I cannot run.
      var ownerKey = sessionId !== "" ? sessionId : "seq:" + String((props as any).seq ?? "?");
      // One card per FILE in this turn.
      //
      // A turn legitimately records the same file twice — the `edit` writes one, a following `bash`
      // that verifies or re-touches it writes another — and both drew, putting two identical cards
      // on screen for one change. `state.records` is newest-first, so the first is the one to keep.
      //
      // Keyed by the record's NAME, and only when it has one: an earlier attempt at filename
      // de-duplication keyed on a possibly-empty path and collapsed a whole turn to nothing. A
      // nameless record falls back to its id, which never collides with a name.
      var seen: Record<string, boolean> = {};
      // The snapshot is authoritative when it has results: it knows exactly which tool calls belong
      // to this turn, whereas the store is a page-wide list the tail can only guess about. Measured:
      // a two-file command put m1.ts AND m2.ts in `fromChat`, while the store only ever carried the
      // first. Falling back to the store keeps older hosts working.
      if (fromChat.length > 0) {
        var seenChat: Record<string, boolean> = {};
        var chatCards = fromChat.filter(function (r) {
          var key = typeof r.name === "string" && r.name !== "" ? "n:" + r.name : "i:" + r.id;
          if (seenChat[key] === true) return false;
          seenChat[key] = true;
          return true;
        });
        // Claim the store's copies of these same comparisons. This path returns early, so without
        // this the sidebar count stayed at zero for every turn — the card drew, and the page-wide
        // store never learned it had happened (measured: `对比 1` never appeared after an edit).
        var claimedChat = false;
        for (var ci = 0; ci < state.records.length; ci++) {
          var cr = state.records[ci];
          if (cr.session === undefined) { cr.session = ownerKey; cr.turn = turn; claimedChat = true; }
        }
        if (claimedChat) notify();
        return h(
          "div",
          { className: "dsw-diffs-tail", "data-testid": "diffs-turn-tail", "data-turn": String(turn) },
          chatCards.map(function (rec) { return h(DiffCard, { key: rec.id, callId: rec.id, record: rec } as never); }),
        );
      }
      var mine = state.records.filter(function (r) {
        if (r.session !== ownerKey || r.turn !== turn) return false;
        var key = typeof r.name === "string" && r.name !== "" ? "n:" + r.name : "i:" + r.id;
        if (seen[key] === true) return false;
        seen[key] = true;
        return true;
      });
      if (!mine.length) {
        // A card cannot know its turn when it draws (a `tool-result` node carries `seq` but no
        // `turn`), so the tail that follows it stamps both: the pair is the identity, and a stamp is
        // written once, so a later conversation can never take it.
        var claimedAny = false;
        for (var i = 0; i < state.records.length; i++) {
          var r = state.records[i];
          if (r.session === undefined) { r.session = ownerKey; r.turn = turn; claimedAny = true; }
        }
        // The sidebar count only counts claimed records, so it must hear about this or it stays at
        // zero for a turn that just drew a card (measured: the foot button disappeared after an edit).
        if (claimedAny) notify();
        // Re-apply the SAME per-file de-duplication. Re-filtering on the pair alone dropped the
        // `seen` map and drew every record for the turn — measured: one edit, two identical cards.
        var seen2: Record<string, boolean> = {};
        mine = state.records.filter(function (r) {
          if (r.session !== ownerKey || r.turn !== turn) return false;
          var key = typeof r.name === "string" && r.name !== "" ? "n:" + r.name : "i:" + r.id;
          if (seen2[key] === true) return false;
          seen2[key] = true;
          return true;
        });
      }
      if (!mine.length) return null;
      return h(
        "div",
        { className: "dsw-diffs-tail", "data-testid": "diffs-turn-tail", "data-turn": String(turn) },
        mine.map(function (rec) { return h(DiffCard, { key: rec.id, callId: rec.id, record: rec } as never); }),
      );
    }

    /**
     * Collapse long runs of unchanged rows.
     *
     * Returns the rows to draw, where a long `same` run becomes one fold marker that expands on
     * click. Without this a 300-line file pushes the rest of the conversation off the screen, which
     * is the difference the reader noticed between this card and the site.
     */
    function FoldedLines(props: { lines: DiffLine[]; hunkKey: string; draw: (l: DiffLine, i: number) => unknown }): unknown {
      var FOLD_AFTER = 3;
      var [openAll, setOpenAll] = React.useState<Record<string, boolean>>({});
      var lines = props.lines || [];
      var out: unknown[] = [];
      var i = 0;
      while (i < lines.length) {
        var op: string = (lines[i] as any).op || (lines[i] as any).kind || "same";
        if (op !== "same") {
          out.push(props.draw(lines[i], i));
          i += 1;
          continue;
        }
        var j = i;
        while (j < lines.length && (((lines[j] as any).op || (lines[j] as any).kind || "same") === "same")) j += 1;
        var run = j - i;
        var key = props.hunkKey + ":" + i;
        if (run <= FOLD_AFTER * 2 || openAll[key]) {
          for (var k = i; k < j; k++) out.push(props.draw(lines[k], k));
        } else {
          for (var a = i; a < i + FOLD_AFTER; a++) out.push(props.draw(lines[a], a));
          out.push(
            h(
              "div",
              {
                key: "fold" + i,
                className: "dsw-fold",
                onClick: function (kk: string) { return function () { setOpenAll(Object.assign({}, openAll, { [kk]: true })); }; }(key),
              },
              "⋯ 展开 " + (run - FOLD_AFTER * 2) + " 行未改动",
            ),
          );
          for (var b = j - FOLD_AFTER; b < j; b++) out.push(props.draw(lines[b], b));
        }
        i = j;
      }
      return h("div", null, out);
    }

    /**
     * The side-by-side view: old on the left, new on the right, a row per paired line.
     *
     * The card had been one column with two line numbers, which is a unified diff — readable, but
     * not what the site shows, and the reason it read as "a plain code block" beside it. A deleted
     * row exists only on the left and an added row only on the right; unchanged rows appear on both.
     */
    function buildRows(lines: DiffLine[]): Array<{ left?: DiffLine; right?: DiffLine }> {
      var out: Array<{ left?: DiffLine; right?: DiffLine }> = [];
      var pending: DiffLine[] = [];
      for (var i = 0; i < lines.length; i++) {
        var ln: any = lines[i];
        var op: string = ln.op || ln.kind || "same";
        if (op === "same") {
          for (var p = 0; p < pending.length; p++) out.push({ left: pending[p] });
          pending = [];
          out.push({ left: ln, right: ln });
        } else if (op === "mod" || op === "update") {
          // An update is one row present on both sides, not a deletion plus an insertion: `side()`
          // splits its `old → new` text per column.
          for (var pm = 0; pm < pending.length; pm++) out.push({ left: pending[pm] });
          pending = [];
          out.push({ left: ln, right: ln });
        } else if (op === "del") {
          pending.push(ln);
        } else {
          var partner = pending.shift();
          out.push({ left: partner, right: ln });
        }
      }
      for (var q = 0; q < pending.length; q++) out.push({ left: pending[q] });
      return out;
    }

    function TwoPane(props: { hunks?: DiffHunk[]; binary?: boolean; file?: string }): unknown {
      // Every hook runs before any branch: the host renders this component once with an empty
      // props object, and a hook after an early return gives the two renders different hook counts,
      // which unmounts the subtree.
      var [foldOpen, setFold] = React.useState<Record<string, boolean>>({});
      var hunks = props.hunks || [];
      var lines: DiffLine[] = [];
      for (var hh = 0; hh < hunks.length; hh++) lines = lines.concat(hunks[hh].lines || []);
      if (!lines.length) {
        return h("div", { className: "dsw-diffs-empty" }, props.binary ? "二进制文件：在本地视图中查看" : "两版内容一致");
      }
      // Each hunk is paired on its own: a deletion in one hunk must not be paired with an insertion
      // in the next, which is what concatenating first would do.
      var rows: Array<{ left?: DiffLine; right?: DiffLine; gap?: boolean; header?: string }> = [];
      for (var hi2 = 0; hi2 < hunks.length; hi2++) {
        // A separator that names the hunk: in a long file, a bare ⋯ says nothing about where you
        // are, and the unified view shows the @@ header there.
        if (hi2 > 0) rows.push({ gap: true, header: hunks[hi2].header || "@@ hunk " + (hi2 + 1) + " @@" });
        var part = buildRows(hunks[hi2].lines || []);
        for (var pi = 0; pi < part.length; pi++) rows.push(part[pi]);
      }
      // A row the reader cares about: anything that is not unchanged context. Kept beside `side`
      // so the marker and the class it explains cannot drift apart.
      function isChange(line: DiffLine | undefined): boolean {
        if (!line) return false;
        var op = String((line as any).op || (line as any).kind || "same");
        return op !== "same" && op !== "equal";
      }

      /**
       * The text for one column of a document row, with the words that changed tinted.
       *
       * The kernel reports word-level `segments` for a paired paragraph edit, and the single-column
       * view has drawn them for a while — but `side()` did not, so in the DEFAULT side-by-side
       * layout a document change read as one flat "old → new" string. Measured: a .docx with
       * `30 日 → 45 日` showed zero `dsw-seg-*` spans.
       * @param line - the row.
       * @param text - already split to this column's half.
       * @param which - "old" keeps deletions, "new" keeps insertions.
       * @param file - for syntax colouring.
       * @param keyPrefix - React key prefix.
       * @returns the column's text, tinted where the words differ.
       */
      function sideText(line: DiffLine, text: string, which: "old" | "new", file: string, keyPrefix: string): unknown {
        var segs = (line as any).inline || (line as any).segments;
        if (!Array.isArray(segs) || !segs.length) return colourLine(h, text, file, "hl");
        var side = segs.filter(function (seg: any) {
          var op = String(seg.op || "");
          if (which === "old") return op === "del" || op === "delete" || op === "same";
          return op === "ins" || op === "insert" || op === "add" || op === "same";
        });
        if (!side.length) return colourLine(h, text, file, "hl");
        return h("span", null, side.map(function (seg: any, i: number) {
          var op = String(seg.op || "");
          var changed = which === "old" ? op === "del" || op === "delete" : op === "ins" || op === "insert" || op === "add";
          return h("span", { key: keyPrefix + i, className: changed ? (which === "old" ? "dsw-seg-del" : "dsw-seg-ins") : undefined }, String(seg.text == null ? "" : seg.text));
        }));
      }

      function side(line: DiffLine | undefined, which: "old" | "new"): unknown {
        if (!line) return h("div", { className: "dsw-2p-side dsw-2p-blank" });
        var op: string = (line as any).op || (line as any).kind || "same";
        var no = which === "old" ? (line as any).oldLine : (line as any).newLine;
        // A deleted row is old-side only, an inserted row new-side only; the other side is blank.
        if (op === "del" && which === "new") return h("div", { className: "dsw-2p-side dsw-2p-blank" });
        if ((op === "ins" || op === "add") && which === "old") return h("div", { className: "dsw-2p-side dsw-2p-blank" });
        var cls = op === "add" || op === "ins" ? "add" : op === "del" ? "del" : op === "mod" ? "mod" : op === "move" ? "move" : "";
        // An update row carries one sentence, `old → new`, because in a unified view that is the
        // most useful form. Side by side it has to be split, or the same combined text appears in
        // both columns and neither side says what that side actually contains.
        var text = String((line as any).text || "");
        if (op === "mod" || op === "update") {
          var arrow = text.indexOf(" → ");
          if (arrow > 0) text = which === "old" ? text.slice(0, arrow) : text.slice(arrow + 3);
        }
        return h(
          "div",
          { className: "dsw-2p-side " + cls + (cls === "add" ? " dsw-2p-pad" : cls === "del" ? " dsw-2p-rem" : "") },
          h("span", { className: "dsw-diffs-ln" }, no == null ? "" : String(no)),
          // A document IS a binary file, but its rows are prose the card can tint: `props.binary`
          // sent every Word/Excel/PDF row down the plain-text path and skipped `sideText` entirely,
          // which is why word-level tinting never appeared on the default view for exactly the
          // families the kernel reports segments for. Skip syntax colouring for them, not tinting.
          h("span", { className: "dsw-2p-txt" }, sideText(line, text, which, props.binary ? "" : (props.file || ""), "p" + which + no)),
        );
      }
      // Unchanged runs fold away, in BOTH columns at once: each column is drawn from the same
      // `rows`, so a fold inserted in one alone would put the two sides out of step — the very
      // misalignment that makes a side-by-side view untrustworthy.
      var FOLD_AFTER = 3;
      var shown: Array<any> = [];
      (function () {
        // A run is only folded when it is long enough to be worth it; a short one is DRAWN. The
        // first version counted the run but never emitted it, so every unchanged line vanished and
        // a two-line diff rendered as just its changed rows.
        var pendingRun: any[] = [];
        var flushRun = function () {
          if (pendingRun.length > FOLD_AFTER * 2) {
            // Keep the edges so the change has context, fold the middle.
            for (var head = 0; head < FOLD_AFTER; head++) shown.push(pendingRun[head]);
            shown.push({ fold: pendingRun.length - FOLD_AFTER * 2 });
            for (var tail = pendingRun.length - FOLD_AFTER; tail < pendingRun.length; tail++) shown.push(pendingRun[tail]);
          } else {
            for (var keep = 0; keep < pendingRun.length; keep++) shown.push(pendingRun[keep]);
          }
          pendingRun = [];
        };
        for (var ri = 0; ri < rows.length; ri++) {
          var row = rows[ri];
          if (row.gap) { flushRun(); shown.push(row); continue; }
          var opOfRow = String(((row.left || row.right) as any)?.op || "same");
          if (opOfRow === "same") { pendingRun.push(row); continue; }
          flushRun();
          shown.push(row);
        }
        flushRun();
      })();
      // A file the payload reports as created has no old side: every row is an insertion.
      var created = lines.length > 0 && lines.every(function (line) {
        var op = String((line as any).op || (line as any).kind || "same");
        return op === "add" || op === "ins";
      });
      // Where the changes are, down the side — the site's ruler, in the sit's own dialect. It earns
      // its width only on a comparison long enough to scroll; on two rows it is noise.
      // The reader's position on a long comparison, drawn as a band over the marks — the site's
      // ruler shows this and the card did not, so on a 200-row file "where are the changes" and
      // "where am I" could not be read together. `useRef` is supported by the unit tests' fake
      // React, so this stays renderable headlessly.
      var hostRef = React.useRef<HTMLDivElement | null>(null);
      var viewport = React.useState<[number, number] | null>(null);
      var band = viewport[0];
      React.useEffect(function () {
        var node = hostRef.current;
        var scroller = node ? (node.closest(".dsw-diffs-body") as HTMLElement | null) : null;
        if (!scroller) return;
        var update = function (): void {
          var total = scroller.scrollHeight;
          if (!total) { viewport[1](null); return; }
          var top = scroller.scrollTop / total;
          var span = scroller.clientHeight / total;
          viewport[1](span >= 1 ? null : [top, Math.min(1, top + span)]);
        };
        update();
        scroller.addEventListener("scroll", update, { passive: true });
        return function () { scroller.removeEventListener("scroll", update); };
      }, [lines.length]);

      // `n` / `p` step between changes, the way the site's view does. Bound to the scroller rather
      // than the window so two cards on one page cannot both answer the same key, and ignored while
      // a field has focus — the composer is a textarea and "n" is a letter.
      React.useEffect(function () {
        var node = hostRef.current;
        var scroller = node ? (node.closest(".dsw-diffs-body") as HTMLElement | null) : null;
        if (!scroller) return undefined;
        if (scroller.getAttribute("tabindex") === null) scroller.setAttribute("tabindex", "0");
        var onKey = function (event: KeyboardEvent): void {
          if (event.key !== "n" && event.key !== "p") return;
          // Mid-composition means an IME is assembling a character — `n` is the first letter of most
          // pinyin syllables, so answering here would scroll the card out from under someone typing
          // 你 or 跑. `isComposing` covers the document-level case; `keyCode === 229` is what some
          // IMEs on macOS still send instead.
          if (event.isComposing || event.keyCode === 229) return;
          var target = event.target as HTMLElement | null;
          if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) return;
          var rows = Array.prototype.slice.call(scroller.querySelectorAll("[data-change]")) as HTMLElement[];
          if (!rows.length) return;
          // Positions in the scroller's own space: `offsetTop` is relative to the nearest positioned
          // ancestor, which is the grid, so every row would report nearly the same number.
          var origin = scroller.getBoundingClientRect().top - scroller.scrollTop;
          var stops = rows.map(function (row) { return row.getBoundingClientRect().top - origin; });
          stops.sort(function (a, b) { return a - b; });
          var here = scroller.scrollTop;
          var anchor = here + 24;
          var next = event.key === "n"
            ? (stops.filter(function (y) { return y > anchor + 8; })[0] ?? stops[stops.length - 1])
            : ([...stops].reverse().filter(function (y) { return y < anchor - 8; })[0] ?? stops[0]);
          scroller.scrollTo({ top: Math.max(0, next - 24), behavior: "auto" });
          event.preventDefault();
        };
        // Bound to the window, like the site's view: a card body is not focusable by default, so a
        // scroller-scoped listener never fires unless the reader happens to click exactly on it.
        // The field guard below keeps `n` out of the composer.
        //
        // Scoped to the card the pointer is over. Every card on a page mounts this effect, so a bare
        // window listener made one `n` scroll ALL of them — measured: two cards both moved to 18.5
        // from a single keypress, and a reader who moved the mouse to another card would have moved
        // both.
        var active = false;
        var enter = function () { active = true; };
        var leave = function () { active = false; };
        var host = hostRef.current;
        if (host) {
          host.addEventListener("mouseenter", enter);
          host.addEventListener("mouseleave", leave);
        }
        var guarded = function (event: KeyboardEvent): void {
          // One card on the page: answer without asking the reader to hover first. Several: only the
          // one under the pointer, or a single `n` would move all of them.
          if (!active) {
            // Count only cards in the transcript. The collapsed "N 次工具调用" group draws the same
            // comparison in the tool view, so a bare query finds two cards where the reader sees one
            // — and the guard then refuses to answer on a page with a single visible card.
            var visible = document.querySelectorAll(
              '[data-testid="diffs-turn-tail"] [data-testid="diffs-card"]',
            ).length;
            if (visible > 1) return;
          }
          onKey(event);
        };
        window.addEventListener("keydown", guarded);
        return function () {
          window.removeEventListener("keydown", guarded);
          if (host) {
            host.removeEventListener("mouseenter", enter);
            host.removeEventListener("mouseleave", leave);
          }
        };
      }, [lines.length]);
      var rulerMarks: Array<{ at: number; kind: string }> = [];
      if (lines.length >= 8 && typeof rulerMarksFrom === "function") {
        try {
          // The site's ruler speaks `kind: insert|delete|equal`; a `portable@1` hunk speaks
          // `op: add|del|same`. Passing the rows through unchanged made the ruler silently empty —
          // it looked for `kind`, found `undefined`, and drew nothing.
          rulerMarks = rulerMarksFrom(
            hunks.map(function (hh) {
              return {
                operation: "lines",
                lines: (hh.lines || []).map(function (row) {
                  var op = String((row as any).op || (row as any).kind || "same");
                  return {
                    kind:
                      op === "add" || op === "ins" || op === "insert"
                        ? "insert"
                        : op === "del" || op === "delete"
                          ? "delete"
                          : op === "move"
                            ? "move"
                            : op === "mod" || op === "update"
                              ? "style"
                              : "equal",
                  };
                }),
              };
            }),
            lines.length,
          );
        } catch {
          // An older kernel shape must not cost the reader the rows.
          rulerMarks = [];
        }
      }
      var ruler = rulerMarks.length || band
        ? h("div", { className: "dsw-ruler", "data-testid": "diffs-ruler", title: rulerMarks.length + " 处改动" },
            rulerMarks.map(function (mark, mi) {
              return h("i", { key: "m" + mi, className: "dsw-ruler-mark " + mark.kind, style: { top: (mark.at * 100) + "%" } });
            }),
            band
              ? h("i", {
                  key: "band",
                  className: "dsw-ruler-window",
                  "data-testid": "diffs-ruler-window",
                  style: { top: (band[0] * 100) + "%", height: ((band[1] - band[0]) * 100) + "%" },
                })
              : null)
        : null;
      // One grid row per pair: the two columns are grid ITEMS placed side by side, and a gap or a
      // fold is an item that spans both. Emitting them per column was what let the sides drift.
      const cells: unknown[] = [];
      shown.forEach(function (r, i) {
        if (r.fold) {
          cells.push(h("div", { key: "f" + i, className: "dsw-fold dsw-fold--span", onClick: function () { setFold({}); } }, "⋯ " + r.fold + " 行未改动"));
          return;
        }
        if (r.gap) {
          // A separator spans every track, so it is a full-width row between the hunks. The site's
          // unified view pins `@@ … @@` at the top of each hunk for exactly this reason: in a long
          // comparison a bare ⋯ says nothing about where you are.
          cells.push(h("div", { key: "g" + i, className: "dsw-2p-gap" }, String(r.header || ("@@ hunk " + (i + 1) + " @@"))));
          return;
        }
        cells.push(h("div", { key: "l" + i, className: "dsw-2p-row-l", "data-change": isChange(r.left) ? "" : undefined }, side(r.left, "old")));
        cells.push(h("div", { key: "r" + i, className: "dsw-2p-row-r", "data-change": isChange(r.right) ? "" : undefined }, side(r.right, "new")));
      });
      return h(
        "div",
        { className: "dsw-2p" + (props.binary ? " dsw-2p--doc" : ""), ref: hostRef },
        ruler,
        // A created file has no old side at all. Drawing it as a column of blanks reads as a
        // failed comparison; naming it reads as what happened.
        h("div", { className: "dsw-2p-head" }, created ? "旧版 · 空文件（新建）" : "旧版"),
        h("div", { className: "dsw-2p-head" }, "新版"),
        cells,
      );
    }

    /**
     * The site's own diff view, for payloads it understands.
     *
     * `RichHunkView` is the component the website draws, so using it here is what "one rendering"
     * actually means: a change to it reaches both surfaces. It needs an i18n provider (the site
     * mounts one at the app root) and Tailwind's classes, which the host does not ship — the
     * stylesheet is injected once by `ensureSiteCss`.
     * @param props - the comparison and the file it belongs to.
     * @returns the site's view, or null when the payload has no rows for it.
     */
    /**
     * A React error boundary around the site's view.
     *
     * The view throws during render (inside React), and an uncaught render error does not just fail
     * the view: React discards the nearest boundary's whole subtree, which here is the card. The
     * boundary catches it and draws the card's own renderer instead, so a regression in the shared
     * view costs a fallback rather than a missing diff.
     */
    var SiteBoundary = (function () {
      var Base = (React as any).Component;
      if (typeof Base !== "function") return null;
      function Boundary(props: any) {
        Base.call(this, props);
        this.state = { failed: false };
      }
      Boundary.prototype = Object.create(Base.prototype);
      Boundary.prototype.constructor = Boundary;
      Boundary.getDerivedStateFromError = function () { return { failed: true }; };
      Boundary.prototype.componentDidCatch = function (error: unknown) {
        try { (globalThis as any).__diffsSiteViewError = String(error).slice(0, 200); } catch { /* no globalThis */ }
      };
      Boundary.prototype.render = function () {
        return this.state.failed ? this.props.fallback : this.props.children;
      };
      return Boundary as any;
    })();

    /**
     * Whether the site's view can draw this comparison.
     *
     * A document is prose, which `RichHunkView` is not: it numbers lines and colours source. It is
     * also withheld in a test environment, where there is no i18n provider and the component would
     * throw inside React instead of at this check.
     * @param diff - the card's model.
     * @returns true when the site view should take the body.
     */
    function siteViewUsable(diff: { hunks?: DiffHunk[]; binary?: boolean }): boolean {
      if (!diff.hunks || !diff.hunks.length) return false;
      if (diff.binary) return false;
      // A test renders the tree by hand, with no i18n provider and no DOM; the site view needs
      // both, so the unit tests of the card's own renderer opt out here.
      // OPT-IN, and it does not work yet — the boundary now says why instead of the card vanishing.
      //
      // Decoupling the view from the i18n provider removed one blocker; the other remains and is
      // the real one: `RichHunkView` calls `useContext` and gets `Cannot read properties of null
      // (reading 'useContext')`, because the site's module tree resolves React to the copy that was
      // bundled at build time, not the page's. Sharing the page's React is not reachable from an
      // IIFE bundle (every shim tried made all 55 client entries fail to import).
      //
      // So the flag stays off: the card uses its own renderer, the boundary catches a regression in
      // the shared view instead of losing the row, and the fix belongs upstream — either the host
      // serving its module table to a factory-time `require`, or the site's views dropped to
      // providers-free components.
      if ((globalThis as any).__diffsSiteView !== true) return false;
      return typeof RichHunkView === "function";
    }

    function SiteView(props: { hunks?: DiffHunk[]; binary?: boolean; file?: string }): unknown {
      var hunks = props.hunks || [];
      if (!hunks.length || props.binary) return null;
      var rich: Array<{ header: string; lines: Array<{ kind: string; oldLine: number | null; newLine: number | null; text: string; inline?: unknown }> }> = [];
      for (var hi = 0; hi < hunks.length; hi++) {
        var lines = honksLines(hunks[hi]);
        if (!lines.length) continue;
        rich.push({ header: hunks[hi].header || "", lines: lines as never });
      }
      if (!rich.length) return null;
      // No `I18nProvider`: the view reads its five labels optionally now and falls back to the
      // default copy, and the provider loads its dictionary asynchronously — inside a card that is
      // a guaranteed first-render miss for something the card does not need.
      return h(RichHunkView, { hunks: rich, doc: "code", file: props.file || "" });
    }

    /**
     * Translate one `portable@1` hunk into the site view's row shape.
     * @param hunk - the wire hunk.
     * @returns rows with the site's `kind` vocabulary.
     */
    function honksLines(hunk: DiffHunk): unknown[] {
      var out: unknown[] = [];
      var lines = hunk.lines || [];
      for (var li = 0; li < lines.length; li++) {
        var line = lines[li];
        var op = String((line as any).op || (line as any).kind || "same");
        out.push({
          kind:
            op === "add" || op === "ins" || op === "insert"
              ? "insert"
              : op === "del" || op === "delete"
                ? "delete"
                : op === "move"
                  ? "move"
                  : "equal",
          oldLine: (line as any).oldLine == null ? null : (line as any).oldLine,
          newLine: (line as any).newLine == null ? null : (line as any).newLine,
          text: String((line as any).text || ""),
          inline: Array.isArray((line as any).segments) ? (line as any).segments : undefined,
        });
      }
      return out;
    }

    function Hunks(props: { hunks?: DiffHunk[]; binary?: boolean; file?: string }): unknown {
      var hunks = props.hunks || [];
      if (!hunks.length) {
        return h("div", { className: "dsw-diffs-empty" }, props.binary ? "二进制文件：在本地视图中查看" : "两版内容一致");
      }
      return h(
        "div",
        null,
        hunks.map(function (hunk, hi) {
          return h(
            "div",
            { key: "h" + hi, className: "dsw-diffs-hunk" },
            h("div", { className: "dsw-diffs-hunkhead" }, hunk.header || "@@ hunk " + (hi + 1) + " @@"),
            h(FoldedLines, {
              hunkKey: "h" + hi,
              lines: hunk.lines || [],
              draw: function (line: any, li: number) {
                var op: string = line.op || line.kind || "same";
                var cls = op === "add" || op === "ins" ? "add" : op === "del" ? "del" : op === "mod" ? "mod" : op === "move" ? "move" : "";
                // Character-level segments when the engine supplied them: the site tints only the
                // characters that moved, and a card that tints the whole line reads as "this line
                // changed" rather than "these three characters did".
                // The engine calls them `segments` on one path and `inline` on another; both are the
                // same character-level split, and reading only one is why the tint never appeared.
                var segs = Array.isArray((line as any).inline)
                  ? (line as any).inline
                  : Array.isArray((line as any).segments)
                    ? (line as any).segments
                    : null;
                var body: unknown = h(
                  "span",
                  { className: "dsw-diffs-mark" },
                  cls === "add" ? "+" : cls === "del" ? "\u2212" : cls === "move" ? "~" : " ",
                );
                var textPart: unknown = segs && segs.length
                  ? h(
                      "span",
                      null,
                      segs.map(function (seg: any, si: number) {
                        // The kernel spells these `ins` / `del` / `same`; the line-level rows use
                        // `add` / `del`. Comparing against `insert` / `delete` matched neither, so
                        // every segment rendered unstyled and the word tint never appeared — which
                        // is why a document change read as one flat "old → new" string.
                        var op = String(seg.op || "");
                        var sc = op === "ins" || op === "insert" || op === "add"
                          ? "dsw-seg-ins"
                          : op === "del" || op === "delete"
                            ? "dsw-seg-del"
                            : "";
                        if (seg.mark === "strong") sc += " dsw-seg-strong";
                        return h("span", { key: si, className: sc }, String(seg.text == null ? "" : seg.text));
                      }),
                    )
                  : colourLine(h, line.text || "", props.file || "", "hl");
                // A document is read as paragraphs, not as numbered source lines: `45 日 → 30 日` in
                // a contract has no line number worth a gutter, and a monospace column of XML
                // paragraphs is what made the Word card read as broken code rather than a redline.
                if (props.binary) {
                  return h(
                    "div",
                    { key: "l" + li, className: "dsw-diffs-line dsw-doc-line " + cls },
                    h("span", { className: "dsw-diffs-mark" }, cls === "add" ? "+" : cls === "del" ? "\u2212" : cls === "move" ? "~" : " "),
                    h("span", { className: "dsw-diffs-txt" }, body ? null : null, textPart),
                  );
                }
                return h(
                  "div",
                  { key: "l" + li, className: "dsw-diffs-line " + cls },
                  h("span", { className: "dsw-diffs-ln" }, line.oldLine == null ? "" : String(line.oldLine)),
                  h("span", { className: "dsw-diffs-ln" }, line.newLine == null ? "" : String(line.newLine)),
                  h("span", { className: "dsw-diffs-txt" }, body, textPart),
                );
              },
            }),
          );
        }),
      );
    }

    // the host passes the tool call block; only these parts are read
    /**
     * An `edit` / `write` / `apply_patch` result, drawn as a diff.
     *
     * These tools do not return diff JSON: they return a line or two of prose ("Edited
     * /path/app.js, +1 -1"). What they *do* carry is the arguments — the path, plus `old_string`
     * and `new_string` for an edit, or `content` for a write — which is enough for the row that
     * matters: which file, and which characters moved.
     */
    /**
     * An `edit` / `write` / `apply_patch` row, drawn with the same card the comparison uses.
     *
     * These tools do not return diff JSON — they return a line of prose. What they carry is the
     * call arguments (`file_path`, `old_string`, `new_string`), which is enough to build the same
     * `DiffRecord` the comparison card already knows how to draw, so there is one renderer.
     */
    function EditCard(props: { block?: any; callId?: string }): unknown {
      var block = (props && props.block) || {};
      // Our host half writes the real comparison into the result's meta. Reading it first is the
      // difference between a card that shows the change and one that says "两版内容一致" over a file
      // the agent plainly edited.
      //
      // The cause, stated precisely after reproducing it: an `edit` of a DOCUMENT (`45` → `30` in a
      // .docx) carries no `old_string` / `new_string` at all — the agent drives python-docx through
      // `bash` — so the arguments held nothing to derive rows from and the card was empty. Text
      // edits were never affected: `"a" !== "b"` on the same line index yields +1/−1, which a
      // reconstruction of the old code confirms (+1 -1, not +0 -0).
      //
      // This comment used to blame edits inside one line. That was wrong, and wrong in a way that
      // would send the next reader looking at line-splitting instead of at arguments.
      // The marker is on `meta`, and the card below reads it through `parseResult`. This branch only
      // decides whether to hand the row to `DiffCard`; the payload itself is parsed there.
      //
      // An earlier version of this comment claimed `parseResult` "never matched" a shell payload —
      // it does, and has since `meta.files` was handled; keeping that line here would send the next
      // reader looking for a second bug that is not there.
      var meta = (block as any) && (block as any).meta;
      if (meta && typeof meta === "object" && meta.schema === "diffs.work/portable@1") {
        return h(DiffCard, { block: block, callId: String((props && props.callId) || "") } as never);
      }
      // No payload means this call changed no file we could compare — a `ls`, a `cat`, a failed
      // edit. Deriving rows from the arguments produced a second, EMPTY card beside the real one
      // (measured: one edit showed as three cards, two of them `+0 -0`), because a shell command
      // has no `old_string`/`new_string` to derive anything from. Declining the row lets the host
      // draw its own, which is the honest thing for a call that is not a diff.
      var callName = String((block as any).name || (block as any).toolName || (props as any).toolName || "");
      if (callName === "bash" || callName === "edit" || callName === "write") return null;
      var args = argsOf(block) || {};
      var file = String(args.path || args.file_path || args.filePath || args.file || "");
      var oldStr = args.old_string != null ? String(args.old_string) : args.oldString != null ? String(args.oldString) : null;
      var newStr = args.new_string != null ? String(args.new_string) : args.newString != null ? String(args.newString) : null;
      var whole = typeof args.content === "string" ? args.content : null;

      var rows: DiffRow[] = [];
      var added = 0;
      var removed = 0;
      if (oldStr != null || newStr != null) {
        var oldLines = String(oldStr || "").split("\n");
        var newLines = String(newStr || "").split("\n");
        for (var i = 0; i < oldLines.length || i < newLines.length; i++) {
          var a = oldLines[i];
          var b = newLines[i];
          if (a === b) {
            if (a != null) rows.push({ op: "same", oldLine: i + 1, newLine: i + 1, text: a });
            continue;
          }
          if (a != null) { rows.push({ op: "del", oldLine: i + 1, newLine: null, text: a }); removed++; }
          if (b != null) { rows.push({ op: "add", oldLine: null, newLine: i + 1, text: b }); added++; }
        }
      } else if (whole != null) {
        var wl = whole.split("\n");
        for (var w = 0; w < Math.min(wl.length, 20); w++) rows.push({ op: "same", oldLine: w + 1, newLine: w + 1, text: wl[w] });
      }

      var record = {
        id: String((props && props.callId) || file || "edit"),
        name: baseName(file) || "edit",
        oldPath: file,
        newPath: file,
        family: guessFamily(file),
        hunks: rows.length ? [{ header: "@@ " + baseName(file) + " @@", lines: rows }] : [],
        rows: rows,
        added: added,
        removed: removed,
        summary: rows.length ? "+" + added + " / -" + removed : "",
        pending: false,
      };
      return h(DiffCard, { block: undefined, callId: record.id, record: record } as never);
    }

    function DiffCard(props: { block?: Parameters<typeof toDiff>[0]; callId?: string; argsRaw?: string; content?: unknown; record?: DiffRecord }): unknown {
      // The host calls a tool view with an empty props object once before handing it the real
      // ones. Reading `props.block` unconditionally threw there, and the failure took the real
      // render with it — which is why the card never appeared while the component was clearly
      // being mounted.
      var empty = !props || (!props.block && !props.record && !props.callId);
      var [open, setOpen] = React.useState(true);
      // Side by side by default, matching the site; unified is one click away for a narrow panel.
      var [split, setSplit] = React.useState(true);
      var diff: DiffRecord;
      try {
        diff = React.useMemo(
          function () {
            // `record` lets the edit card reuse this renderer with rows it already built.
            return props.record ? props.record : toDiff(props.block);
          },
          [props.block, props.record],
        );
      } catch (e) {
        // A malformed payload must not take the whole conversation row down.
        return h("div", { className: "dsw-diffs-empty" }, "diff payload unreadable: " + String(e).slice(0, 120));
      }
      // A rendered card is also a record: the pending list must see it.
      React.useEffect(
        function () {
          if (!diff.pending) record(diff);
        },
        [diff.id, diff.pending],
      );
      // The host renders this component once with an empty props object. Returning early *before*
      // the hooks above would give that render a different hook count than the real one, and React
      // unmounts the subtree instead of drawing it — the card was never broken, it was discarded.
      if (empty) return null;
      var base = localBase(ctx);
      var link = base + "/#/compare";
      // Whether the viewer is up, so the footer can say so instead of offering a dead link. The
      // DockStrip already probed `/api/health`; the card's own footer did not, so it read
      // "在本地视图中打开 ↗" over a link that goes nowhere — measured on a machine where 5279 had
      // nothing listening and the anchor carried no hint of it.
      var online = React.useState<boolean | null>(null);
      var alive = online[0];
      var setAlive = online[1];
      React.useEffect(function () {
        var stopped = false;
        fetch(base + "/api/health", { mode: "cors" })
          .then(function (r) { return r.ok; })
          .catch(function () { return false; })
          .then(function (ok) { if (!stopped) setAlive(!!ok); });
        return function () { stopped = true; };
      }, [base]);
      return h(
        "div",
        { className: "dsw-diffs-card", "data-testid": "diffs-card" },
        h(
          "div",
          { className: "dsw-diffs-head", onClick: function () { setOpen(!open); } },
          h("span", null, open ? "▾" : "▸"),
          h("span", { className: "dsw-diffs-name" }, diff.name),
          h("button", {
            className: "dsw-toggle",
            onClick: function (e: any) { if (e && e.stopPropagation) e.stopPropagation(); setSplit(!split); },
          }, split ? "单栏" : "并排"),
          h("span", { className: "dsw-diffs-count" },
            h("span", { className: "dsw-diffs-add" }, "+" + diff.added),
            h("span", { className: "dsw-diffs-del" }, "-" + diff.removed),
            diff.modified ? h("span", { className: "dsw-diffs-mod" }, "~" + diff.modified) : null,
            diff.moved ? h("span", { className: "dsw-diffs-move" }, ">" + diff.moved) : null,
          ),
        ),
        open
          ? h("div", { className: "dsw-diffs-body" },
              // Draw the OpenUI tree the tool produced, so this surface and every other one are
              // showing the same description rather than two renderers that can drift.
              // `Hunks` first, `openui` as the fallback — not the other way round.
              //
              // `toOpenUI()` describes a comparison as Card + Text + Table(行号|类型|内容), which is
              // the right shape for a surface with nothing better. This one has better: `Hunks`
              // draws the two line-number columns, the +/- marker and the add/del/mod/move colours
              // the site uses. Rendering the table here is what made the desktop card look like a
              // plain code block beside the website.
              // The site's own view draws it. `SiteView` returns null for a document or a payload
              // it has no rows for, and the card's own renderer takes over — a document needs
              // prose, not a numbered code column.
              // `h()` returns an element DESCRIPTION, never null, so `??` could not fall back: the
              // decision has to be made here, from the same facts `SiteView` checks.
              diff.hunks && diff.hunks.length && siteViewUsable(diff) && SiteBoundary !== null
                ? h(SiteBoundary, {
                  fallback: split
                    ? h(TwoPane, { hunks: diff.hunks, binary: diff.binary, file: diff.name })
                    : h(Hunks, { hunks: diff.hunks, binary: diff.binary, file: diff.name }),
                }, h(SiteView, { hunks: diff.hunks, binary: diff.binary, file: diff.name }))
                : diff.hunks && diff.hunks.length
                ? (split
                  ? h(TwoPane, { hunks: diff.hunks, binary: diff.binary, file: diff.name })
                  : h(Hunks, { hunks: diff.hunks, binary: diff.binary, file: diff.name }))
                : diff.openui
                  ? h(OpenUICard, { source: diff.openui })
                  : h(Hunks, { hunks: [], binary: diff.binary }))
          : null,
        h(
          "div",
          { className: "dsw-diffs-foot" },
          h("span", null, diff.summary || (diff.pending ? "对比中…" : "")),
          alive === false
            // A link that cannot work should not read as an invitation. Say what is wrong and how to
            // fix it, in the same space the link occupied.
            ? h("span", { className: "dsw-diffs-link dsw-diffs-link--off", title: "本地视图没有运行" }, "本地视图未运行 · 需先启动")
            : h("a", { className: "dsw-diffs-link", href: link, target: "_blank", rel: "noreferrer" }, "在本地视图中打开 ↗"),
        ),
      );
    }

    // A headless way to draw the card, for tests: rendering the tree is how "the counts say +0 -0
    // beside six real rows" should have been caught before it reached a reader.
    // Exposed so a test can drive the tail with a given host's props — DSH 0.1.6 passes
    // `sessionId`, 0.2.2 does not, and the difference decided whether the card drew at all.
    internals.turnTail = function (props: any) { return TurnTail(props); };
    internals.recordCard = function (d: any) { record(d); };
    internals.render = function (d: any) {
      return DiffCard({ block: undefined, callId: d.id, record: d } as never);
    };

    function PendingList(props: { sessionId?: string }): unknown {
      var [, force] = React.useState(0);
      React.useEffect(function () { return subscribe(function () { force(function (n) { return n + 1; }); }); }, []);
      var [expanded, setExpanded] = React.useState("");
      var base = localBase(ctx);
      if (!state.open) return null;
      // Only this conversation's comparisons.
      //
      // `state.records` is one list for the whole page, capped at 50. In the screenshot that started
      // this work the panel held fifty rows, most from earlier conversations, which is not a
      // "待处理" list — it is an archive with no way to tell which row belongs to what you are
      // reading. A record is stamped with its session by the first tail that draws it, so this
      // filters on that; records from a conversation that never drew a tail are left out rather than
      // guessed at.
      var sessionId = props && typeof props.sessionId === "string" ? props.sessionId : "";
      // `shell.overlay` is root-scoped and may not supply a session id at all. When it does not, the
      // unfiltered list is the honest fallback — an empty panel would be a worse answer than a long
      // one. (Measured before assuming: if the id is absent, `shown` equals every record.)
      var bySession = sessionId === ""
        ? state.records
        : state.records.filter(function (r) { return r.session === sessionId; });
      var shown = bySession.length > 0 ? bySession : state.records;
      return h(
        "div",
        { className: "dsw-diffs-list", "data-testid": "diffs-pending" },
        h(
          "div",
          { className: "dsw-diffs-listhead" },
          h("span", null, "待处理对比"),
          h("span", { className: "dsw-diffs-count" }, String(shown.length)),
          h("span", { className: "dsw-diffs-close", onClick: function () { state.open = false; notify(); } }, "✕"),
        ),
        h(
          "div",
          { className: "dsw-diffs-items" },
          shown.length
            ? shown.map(function (r) {
                var isOpen = expanded === r.id;
                return h(
                  "div",
                  { key: r.id, className: "dsw-diffs-item" },
                  h(
                    "div",
                    { className: "dsw-diffs-row", onClick: function () { setExpanded(isOpen ? "" : r.id); } },
                    h("span", { className: "dsw-diffs-name" }, r.name),
                    h("span", { className: "dsw-diffs-ops" },
                      h("span", { className: "dsw-diffs-add" }, "+" + r.added),
                      h("span", { className: "dsw-diffs-del" }, "-" + r.removed),
                    ),
                  ),
                  isOpen
                    ? h("div", null,
                        h("div", { className: "dsw-diffs-body" }, h(Hunks, { hunks: r.hunks, binary: r.binary })),
                        h("div", { className: "dsw-diffs-foot" },
                          h("a", { className: "dsw-diffs-link", href: base + "/#/compare", target: "_blank", rel: "noreferrer" }, "在本地视图中打开 ↗"),
                        ),
                      )
                    : null,
                );
              })
            : h("div", { className: "dsw-diffs-empty" }, "本会话还没有对比记录。让 agent 调 diff_compare 即可。"),
        ),
      );
    }

    /**
     * Sidebar foot button: opens the pending list.
     *
     * Hidden when there is nothing to compare. It used to render unconditionally as "对比 0", which
     * is a permanent label in the sidebar that says the plugin has done nothing — the same kind of
     * decoration the card work exists to avoid. The plugin's own UI should be quiet until it has
     * something to show.
     */
    function ChangesButton() {
      var [, force] = React.useState(0);
      React.useEffect(function () { return subscribe(function () { force(function (n) { return n + 1; }); }); }, []);
      // Count THIS conversation's comparisons, not the page's. `state.records` is shared by every
      // conversation on the page, so a fresh conversation showed "对比 1" belonging to the one
      // before it (measured in a brand-new conversation with no tool calls at all). Records that
      // no tail has claimed yet are left out — they belong to a turn that has not drawn.
      var mine = state.records.filter(function (r) {
        return typeof r.session === "string" && r.session !== "";
      });
      if (mine.length === 0 && !state.open) return null;
      return h(
        "button",
        {
          type: "button",
          className: "dsw-diffs-btn",
          title: "diffs.work · 对比记录",
          onClick: function () { state.open = !state.open; notify(); },
        },
        "对比 " + mine.length,
      );
    }

    /** Composer dock strip: the latest comparison and the viewer's reachability. */
    function DockStrip() {
      var [alive, setAlive] = React.useState(false);
      var [, force] = React.useState(0);
      React.useEffect(function () { return subscribe(function () { force(function (n) { return n + 1; }); }); }, []);
      React.useEffect(
        function () {
          var stopped = false;
          fetch(localBase(ctx) + "/api/health", { mode: "cors" })
            .then(function (r) { return r.ok; })
            .catch(function () { return false; })
            .then(function (ok) { if (!stopped) setAlive(!!ok); });
          return function () { stopped = true; };
        },
        [],
      );
      // The most recent CLAIMED comparison, not merely the first in the page-wide store. Reading
      // `state.records[0]` showed the previous conversation's comparison above the composer of a
      // brand-new one — the same mistake the sidebar count had.
      var latest = state.records.filter(function (r) {
        return typeof r.session === "string" && r.session !== "";
      })[0];
      // Nothing worth a row means no row. The strip used to be permanent and announced the local
      // viewer's absence on every session — a status line about a feature the reader had not asked
      // for, taking a line above the composer before they had done anything. It now appears only
      // once this session has a comparison to report.
      if (!latest) return null;
      return h(
        "div",
        { className: "dsw-diffs-dock", "data-testid": "diffs-dock" },
        // The viewer's state is an indicator, not a sentence: "未运行（diffs local）" is help for a
        // link the reader may never click.
        h("span", {
          className: "dsw-diffs-dot" + (alive ? "" : " off"),
          title: alive ? "本地视图在线" : "本地视图未运行：diffs local",
        }),
        h("span", { className: "dsw-diffs-recent" }, latest.name + " +" + latest.added + " -" + latest.removed),
        h("button", { type: "button", className: "dsw-diffs-btn", onClick: function () { state.open = !state.open; notify(); } }, "对比记录"),
      );
    }

    /**
     * Register into one slot, and survive if that slot is not there.
     *
     * A host may not expose every slot this plugin targets — the desktop release is not the same
     * build as the web one. Without this, the first `inject` for a missing slot throws out of
     * `apply` and **every later registration is skipped**, including the turn tail, which is where
     * the card is drawn. A missing optional seat must cost that seat only.
     * @param name - the slot to inject into.
     * @param body - the registration to perform.
     */
    function seat(name: string, body: () => unknown): void {
      try {
        ctx.slots.inject(name, body);
      } catch (error) {
        try {
          (globalThis as any).__diffsSeatError = name + ": " + String(error).slice(0, 160);
        } catch { /* no globalThis */ }
      }
    }

    seat("tool.call.toolview", function () {
      var out: Array<() => void> = [];
      out.push(ctx.slots.register({ name: "tool.call.toolview", key: "diff_compare", priority: -1 }, DiffCard) as () => void);
      // Every other tool that changes a file renders through the same card. Installing a diff
      // plugin should change how edits look; before this, an `edit` still drew the host's own row
      // and the person had to ask for `diff_compare` on top of it.
      // `bash` is here because that is how a document is actually edited: an agent driving
      // `python-docx` never calls `edit`. The card reads the payload the host half wrote into the
      // result's meta and falls back to the host's own row when there is none.
      var editKeys = ["edit", "write", "apply_patch", "multi_edit", "str_replace", "bash"];
      for (var i = 0; i < editKeys.length; i++) {
        out.push(ctx.slots.register({ name: "tool.call.toolview", key: editKeys[i], priority: -1 }, EditCard) as () => void);
      }
      return function () { for (var j = 0; j < out.length; j++) out[j](); };
    });
    // The turn's tail, where a diff belongs: after the prose, in the open.
    seat("sidebar.footer.action", function () {
      return ctx.slots.register({ name: "sidebar.footer.action", id: "diffs-changes", order: 5, label: "对比" }, ChangesButton);
    });
    seat("shell.overlay", function () {
      return ctx.slots.register({ name: "shell.overlay", id: "diffs-pending", order: 40 }, PendingList);
    });
    // The host draws "已编辑 N 个文件" at `conversation.chat.turnTail` with the default order 0, so
    // a negative order puts this card ABOVE it — in the open, right after the prose, which is where
    // a reader looks. The seat's currency is `{ turn }`, and that is enough: the cards themselves
    // are already in the store.
    seat("conversation.chat.turnTail", function () {
      return ctx.slots.register({ name: "conversation.chat.turnTail", id: "diffs-turn-tail", order: -10, label: "对比" }, TurnTail);
    });
    seat("conversation.composer.dock", function () {
      return ctx.slots.register({ name: "conversation.composer.dock", id: "diffs-dock", order: 30 }, DockStrip);
    });

    // Session header entry: the same action as the footer button, seated in the header's
    // right-aligned utilities cluster — the one place a session's controls stay visible with the
    // sidebar collapsed or hidden. This is what dsh-diff-approval calls "HeaderEntry".
    seat("conversation.session.header.utilities", function () {
      var looseSlots = ctx.slots as unknown as {
        inject(name: string, callback: () => unknown): void;
        register(config: Record<string, unknown>, component: unknown): unknown;
      };
      try {
        return looseSlots.register({
          name: "conversation.session.header.utilities",
          id: "diffs-header-entry",
          order: -5,
        }, HeaderEntry);
      } catch { return undefined; }
    });

    // Settings section: a top-level DSH Settings page for this plugin's preferences.
    // dsh-diff-approval has a full settings tab with font size, line height, colours, keybindings,
    // split mode, etc. We provide a minimal version that covers the essentials.
    seat("settings.section", function () {
      return ctx.slots.register({
        name: "settings.section",
        id: "diffs-settings",
        order: 100,
        label: function () { return "diffs.work"; },
      }, DiffsSettingsTab);
    });

    // Sidebar right pane tab: a docked panel in the app's right sidebar.
    // dsh-diff-approval registers both the body and the title chip.
    var looseSlots2 = ctx.slots as unknown as {
      inject(name: string, callback: () => unknown): void;
      register(config: Record<string, unknown>, component: unknown): unknown;
    };
    try {
      looseSlots2.inject("sidebar.right.pane.tab", function () {
        return looseSlots2.register({
          name: "sidebar.right.pane.tab",
          key: "diffs-dock-tab",
        }, DiffDockBody);
      });
      looseSlots2.inject("sidebar.right.pane.tab.title", function () {
        return looseSlots2.register({
          name: "sidebar.right.pane.tab.title",
          key: "diffs-dock-tab",
        }, DiffDockTitle);
      });
    } catch { /* no docked tab in this host */ }
  }

  /**
   * Session header entry: a small button in the header's right-aligned utilities cluster.
   * Same action as the footer button — opens the pending list overlay.
   */
  function HeaderEntry(props: any) {
    var React2 = props?.React ?? (typeof window !== "undefined" ? (window as any).React : null);
    if (!React2) return null;
    var [, force] = React2.useState(0);
    React2.useEffect(function () { return subscribe(function () { force(function (n: number) { return n + 1; }); }); }, []);
    var count = state.records.filter(function (r) { return typeof r.session === "string" && r.session !== ""; }).length;
    if (count === 0 && !state.open) return null;
    return React2.createElement("button", {
      type: "button",
      className: "dsw-diffs-btn",
      style: { fontSize: "11px", padding: "2px 8px", borderRadius: "4px", border: "1px solid var(--dsw-alias-border-l2, rgba(127,127,127,.24))", background: "var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08))", color: "var(--dsw-alias-label-secondary, #888)", cursor: "pointer" },
      title: "diffs.work · 对比记录 (" + count + ")",
      onClick: function () { state.open = !state.open; notify(); },
    }, "对比 " + count);
  }

  /**
   * Minimal settings tab: localUrl, tool on/off, commands on/off, card on/off.
   * dsh-diff-approval has a full settings page with font size, line height, colours, keybindings,
   * split mode, markdown preview width, etc. This covers the essentials that the config schema
   * already declares.
   */
  function DiffsSettingsTab(props: any) {
    var React2 = props?.React ?? (typeof window !== "undefined" ? (window as any).React : null);
    if (!React2) return null;
    var h2 = React2.createElement;
    return h2("div", { style: { padding: "16px", maxWidth: "480px" } },
      h2("h3", { style: { marginBottom: "12px", fontSize: "15px", fontWeight: 600 } }, "diffs.work 设置"),
      h2("p", { style: { fontSize: "12px", color: "var(--dsw-alias-label-tertiary, #888)", marginBottom: "16px" } },
        "这些设置通过 cordis.patch.yml 的 config 字段控制。修改后重启会话生效。"),
      h2("div", { style: { display: "flex", flexDirection: "column", gap: "8px", fontSize: "13px" } },
        h2("label", null, "localUrl: ", h2("code", { style: { fontSize: "11px", background: "var(--dsw-alias-bg-layer-2, rgba(127,127,127,.08))", padding: "2px 6px", borderRadius: "3px" } }, DEFAULT_LOCAL)),
        h2("label", null, "tool (注册 diff_compare): ", h2("code", null, "true")),
        h2("label", null, "commands (注册 /diff-*): ", h2("code", null, "true")),
        h2("label", null, "card (覆盖 edit/write/bash 卡片): ", h2("code", null, "true")),
      ),
    );
  }

  /**
   * Docked panel body: renders the PendingList inside the sidebar's right pane tab.
   */
  function DiffDockBody(props: any) {
    var React2 = props?.React ?? (typeof window !== "undefined" ? (window as any).React : null);
    if (!React2) return null;
    // Force the pending list open when docked
    var wasOpen = state.open;
    state.open = true;
    var result = PendingList(props);
    state.open = wasOpen;
    return result;
  }

  /**
   * Docked panel title chip: shows the count in the tab title.
   */
  function DiffDockTitle(props: any) {
    var React2 = props?.React ?? (typeof window !== "undefined" ? (window as any).React : null);
    if (!React2) return null;
    var count = state.records.filter(function (r) { return typeof r.session === "string" && r.session !== ""; }).length;
    return React2.createElement("span", null, "对比" + (count > 0 ? " " + count : ""));
  }

  window.__ModuleLoader__.load({
    id: ID,
    factory: function (require) {
      var React = require("react");
      return {
        name: ID,
        inject: ["slots"],
        apply: function (ctx: SlotContext) {
          // The running page can be asked which build it loaded: an app that packs the client at
          // start keeps executing the bundle it booted with, so "it still looks old" and "it is a
          // different build" must be distinguishable without guessing.
          try { (globalThis as any).__diffsPluginBuild = BUILD; } catch { /* no globalThis */ }
          var doc = typeof document !== "undefined" ? document : null;
          // The site's view needs the site's stylesheet. Injected once for the page, and marked so
          // a reload of the plugin does not stack copies. This runs AFTER `doc` is assigned: with
          // the two lines the other way round, `var doc` hoisting made it `undefined` here and the
          // stylesheet was silently never installed.
          try {
            if (doc && typeof __DIFFS_SITE_CSS__ === "string" && __DIFFS_SITE_CSS__ !== "" && !doc.getElementById("diffs-site-css")) {
              var siteStyle = doc.createElement("style");
              siteStyle.id = "diffs-site-css";
              siteStyle.textContent = String(__DIFFS_SITE_CSS__);
              (doc.head ?? doc.documentElement).appendChild(siteStyle);
            }
          } catch { /* a missing stylesheet must not break the plugin */ }
          // The stylesheet goes in FIRST and unconditionally. It used to be installed inside
          // `ctx.effect`, which meant a host whose context lacks that method — or whose `effect`
          // throws — rendered the card with no CSS at all: every row unstyled, the whole thing
          // reading as an empty card. A missing stylesheet is indistinguishable from an empty diff
          // to a reader, so this must not depend on anything optional.
          var styleTag: HTMLStyleElement | null = null;
          if (doc) {
            try { styleTag = ensureStyle(doc as Document); } catch { /* head may not exist yet */ }
          }
          // Cleanup is still scoped to the plugin's lifetime when the host offers one.
          if (doc && typeof ctx.effect === "function") {
            ctx.effect(function () {
              return function () {
                if (styleTag && styleTag.parentNode) styleTag.parentNode.removeChild(styleTag);
              };
            });
          }
          register(React as ReactLike, ctx);
        },
        // exposed for the host half's tests and for debugging in the console
        // a getter: `register` runs after this object is built, so capturing the value would hand
        // the tests `undefined`
        __internals: {
          toDiff: toDiff,
          state: state,
          OP: OP,
          get render() {
            return internals.render;
          },
          get turnTail() {
            return internals.turnTail;
          },
          get recordCard() {
            return internals.recordCard;
          },
        },
      };
    },
  });
})();