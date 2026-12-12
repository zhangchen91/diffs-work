"use strict";
(() => {
  // packages/core-code/src/index.ts
  var LANGUAGES = {
    ts: { id: "typescript", label: "TypeScript", comments: ["//", "/*"], keywords: ["export", "import", "const", "let", "function", "class", "interface", "type", "return", "async", "await", "if", "else", "for", "while"] },
    tsx: { id: "tsx", label: "TSX", comments: ["//", "/*"], keywords: ["export", "import", "const", "function", "return", "useState", "useEffect"] },
    js: { id: "javascript", label: "JavaScript", comments: ["//", "/*"], keywords: ["export", "import", "const", "let", "function", "class", "return", "async", "await"] },
    jsx: { id: "jsx", label: "JSX", comments: ["//", "/*"], keywords: ["export", "import", "const", "return"] },
    py: { id: "python", label: "Python", comments: ["#"], keywords: ["def", "class", "import", "from", "return", "async", "await", "if", "elif", "else", "for", "while", "in", "not", "and", "or", "is", "None", "True", "False", "try", "except", "finally", "raise", "with", "as", "pass", "lambda", "yield", "global", "nonlocal", "assert", "del", "break", "continue"] },
    rs: { id: "rust", label: "Rust", comments: ["//", "/*"], keywords: ["fn", "struct", "enum", "impl", "pub", "use", "let", "mut", "match", "return"] },
    go: { id: "go", label: "Go", comments: ["//", "/*"], keywords: ["func", "package", "import", "type", "struct", "return", "if", "for", "defer"] },
    java: { id: "java", label: "Java", comments: ["//", "/*"], keywords: ["public", "class", "private", "static", "void", "return", "import", "package"] },
    cs: { id: "csharp", label: "C#", comments: ["//", "/*"], keywords: ["public", "class", "private", "static", "void", "return", "using", "namespace"] },
    c: { id: "c", label: "C", comments: ["//", "/*"], keywords: ["include", "int", "void", "return", "struct", "static"] },
    cpp: { id: "cpp", label: "C++", comments: ["//", "/*"], keywords: ["include", "int", "void", "return", "class", "namespace", "template"] },
    sh: { id: "shell", label: "Shell", comments: ["#"], keywords: ["if", "then", "else", "fi", "for", "do", "done", "function", "export"] },
    sql: { id: "sql", label: "SQL", comments: ["--"], keywords: ["select", "from", "where", "join", "group", "order", "insert", "update", "delete"] },
    vue: { id: "vue", label: "Vue", comments: ["//", "<!--"], keywords: ["template", "script", "style", "export", "default"] },
    toml: { id: "toml", label: "TOML", comments: ["#"], keywords: ["[package]", "[dependencies]"] },
    yaml: { id: "yaml", label: "YAML", comments: ["#"], keywords: [] },
    json: { id: "json", label: "JSON", comments: [], keywords: [] },
    css: { id: "css", label: "CSS", comments: ["/*"], keywords: [] },
    html: { id: "html", label: "HTML", comments: ["<!--"], keywords: [] },
    // The docs promise these, so they must exist: a file the table does not know is reported as
    // "unknown" and never reaches the code view at all.
    kt: { id: "kotlin", label: "Kotlin", comments: ["//", "/*"], keywords: ["fun", "val", "var", "class", "object", "import", "return", "when", "if", "else"] },
    scala: { id: "scala", label: "Scala", comments: ["//", "/*"], keywords: ["def", "val", "var", "class", "object", "import", "return", "match", "case"] },
    swift: { id: "swift", label: "Swift", comments: ["//", "/*"], keywords: ["func", "var", "let", "class", "struct", "enum", "import", "return", "guard"] },
    lua: { id: "lua", label: "Lua", comments: ["--"], keywords: ["function", "local", "end", "if", "then", "else", "return", "for", "while"] },
    rb: { id: "ruby", label: "Ruby", comments: ["#"], keywords: ["def", "class", "module", "end", "if", "else", "return", "require"] },
    php: { id: "php", label: "PHP", comments: ["//", "#", "/*"], keywords: ["function", "class", "public", "private", "return", "namespace", "use"] },
    pl: { id: "perl", label: "Perl", comments: ["#"], keywords: ["sub", "my", "our", "use", "package", "return"] },
    r: { id: "r", label: "R", comments: ["#"], keywords: ["function", "if", "else", "for", "while", "return", "library"] },
    dart: { id: "dart", label: "Dart", comments: ["//", "/*"], keywords: ["class", "void", "final", "var", "import", "return", "async", "await"] },
    scss: { id: "scss", label: "SCSS", comments: ["//", "/*"], keywords: [] },
    xml: { id: "xml", label: "XML", comments: ["<!--"], keywords: [] }
  };
  var BY_EXT = {
    ts: "ts",
    tsx: "tsx",
    mts: "ts",
    cts: "ts",
    js: "js",
    jsx: "jsx",
    mjs: "js",
    cjs: "js",
    py: "py",
    pyi: "py",
    pyw: "py",
    rs: "rs",
    go: "go",
    java: "java",
    cs: "cs",
    c: "c",
    h: "c",
    cpp: "cpp",
    cc: "cpp",
    hpp: "cpp",
    cxx: "cpp",
    hh: "cpp",
    hxx: "cpp",
    kt: "kt",
    kts: "kt",
    scala: "scala",
    swift: "swift",
    lua: "lua",
    rb: "rb",
    php: "php",
    pl: "pl",
    pm: "pl",
    r: "r",
    dart: "dart",
    sh: "sh",
    bash: "sh",
    zsh: "sh",
    sql: "sql",
    vue: "vue",
    toml: "toml",
    yml: "yaml",
    yaml: "yaml",
    json: "json",
    css: "css",
    scss: "scss",
    sass: "scss",
    less: "scss",
    html: "html",
    htm: "html",
    xml: "xml",
    xsd: "xml",
    xsl: "xml",
    plist: "xml",
    svg: "xml",
    rss: "xml",
    atom: "xml"
  };
  function detectLanguage(filename) {
    const ext = filename.split(".").pop()?.toLowerCase() ?? "";
    return LANGUAGES[BY_EXT[ext] ?? "ts"] ?? LANGUAGES.ts;
  }

  // plugins/chrome/src/highlight.ts
  var COMMON = /* @__PURE__ */ new Set([
    "if",
    "else",
    "for",
    "while",
    "return",
    "function",
    "class",
    "const",
    "let",
    "var",
    "import",
    "export",
    "from",
    "new",
    "try",
    "catch",
    "throw",
    "switch",
    "case",
    "break",
    "continue",
    "true",
    "false",
    "null",
    "undefined",
    "async",
    "await",
    "yield"
  ]);
  function highlightPanelLine(line, filename) {
    const ext = (filename.split(".").pop() ?? "").toLowerCase();
    const lang = LANGUAGES[ext] ?? (ext ? null : LANGUAGES.ts) ?? detectLanguage(filename);
    const keywords = new Set(lang?.keywords?.length ? lang.keywords : [...COMMON]);
    const lineComment = (lang?.comments ?? []).find((c) => c !== "/*") ?? null;
    const hasBlock = (lang?.comments ?? []).includes("/*");
    const tokens = [];
    let buf = "";
    let i = 0;
    const flush = (kind) => {
      if (buf) {
        tokens.push({ text: buf, kind });
        buf = "";
      }
    };
    while (i < line.length) {
      if (lineComment && line.startsWith(lineComment, i)) {
        flush(null);
        tokens.push({ text: line.slice(i), kind: "comment" });
        return tokens;
      }
      if (hasBlock && line.startsWith("/*", i)) {
        flush(null);
        const end = line.indexOf("*/", i + 2);
        if (end < 0) {
          tokens.push({ text: line.slice(i), kind: "comment" });
          return tokens;
        }
        tokens.push({ text: line.slice(i, end + 2), kind: "comment" });
        i = end + 2;
        continue;
      }
      const c = line[i];
      if (c === '"' || c === "'" || c === "`") {
        flush(null);
        const triple = c !== "`" && line.startsWith(c + c + c, i) ? c + c + c : null;
        const close = triple ?? c;
        let from = i + close.length;
        let end = -1;
        while (from <= line.length) {
          const at = line.indexOf(close, from);
          if (at < 0) break;
          let backslashes = 0;
          for (let b = at - 1; b >= 0 && line[b] === "\\"; b -= 1) backslashes += 1;
          if (backslashes % 2 === 0) {
            end = at;
            break;
          }
          from = at + 1;
        }
        if (end < 0) {
          tokens.push({ text: line.slice(i), kind: "string" });
          return tokens;
        }
        tokens.push({ text: line.slice(i, end + close.length), kind: "string" });
        i = end + close.length;
        continue;
      }
      if (/[A-Za-z_$]/.test(c)) {
        let j = i + 1;
        while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j += 1;
        const word = line.slice(i, j);
        if (keywords.has(word)) {
          flush(null);
          tokens.push({ text: word, kind: "keyword" });
        } else {
          buf += word;
        }
        i = j;
        continue;
      }
      buf += c;
      i += 1;
    }
    flush(null);
    return tokens;
  }
  var PANEL_TOKEN_COLOUR = {
    comment: { colour: "#8b949e", italic: true },
    string: { colour: "#7ee2b8" },
    keyword: { colour: "#8ecdf5" }
  };

  // plugins/chrome/src/inline-panel.ts
  var MAX_ROWS = 2e3;
  function lineDiff(oldText, newText) {
    const a = oldText.split("\n");
    const b = newText.split("\n");
    const n = a.length;
    const m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i2 = n - 1; i2 >= 0; i2 -= 1) {
      for (let j2 = m - 1; j2 >= 0; j2 -= 1) {
        dp[i2][j2] = a[i2] === b[j2] ? dp[i2 + 1][j2 + 1] + 1 : Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
      }
    }
    const rows = [];
    let i = 0;
    let j = 0;
    while (i < n || j < m) {
      if (i < n && j < m && a[i] === b[j]) {
        rows.push({ op: "same", text: a[i], oldNo: i + 1, newNo: j + 1 });
        i += 1;
        j += 1;
      } else if (i < n && (j >= m || dp[i][j + 1] <= dp[i + 1][j])) {
        rows.push({ op: "del", text: a[i], oldNo: i + 1, newNo: null });
        i += 1;
      } else {
        rows.push({ op: "add", text: b[j], oldNo: null, newNo: j + 1 });
        j += 1;
      }
    }
    return rows;
  }
  function inlineSegments(before, after) {
    const tok = (s) => {
      const out = [];
      const re = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]|[A-Z]+(?![a-z])|[A-Z][a-z]+|[a-z]+|[0-9]+|_+|\s+|[^\s]/g;
      let m2;
      while (m2 = re.exec(s)) out.push(m2[0]);
      return out;
    };
    const A = tok(before);
    const B = tok(after);
    const n = A.length;
    const m = B.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i2 = n - 1; i2 >= 0; i2 -= 1) for (let j2 = m - 1; j2 >= 0; j2 -= 1) dp[i2][j2] = A[i2] === B[j2] ? dp[i2 + 1][j2 + 1] + 1 : Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
    const segs = [];
    const push = (op, text) => {
      const last = segs[segs.length - 1];
      if (last && last.op === op) last.text += text;
      else segs.push({ op, text });
    };
    let i = 0;
    let j = 0;
    const d = [];
    const ins = [];
    const flush = () => {
      if (d.length) push("del", d.join(""));
      if (ins.length) push("ins", ins.join(""));
      d.length = 0;
      ins.length = 0;
    };
    while (i < n || j < m) {
      if (i < n && j < m && A[i] === B[j]) {
        flush();
        push("same", A[i]);
        i += 1;
        j += 1;
      } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
        ins.push(B[j]);
        j += 1;
      } else if (i < n) {
        d.push(A[i]);
        i += 1;
      }
    }
    flush();
    return segs;
  }
  function changeBlocks(rows) {
    const blocks = [];
    let cur = null;
    for (let i = 0; i < rows.length; i += 1) {
      const r = rows[i];
      if (r.op === "same") {
        if (cur) {
          blocks.push(cur);
          cur = null;
        }
        continue;
      }
      if (!cur) cur = { start: i, end: i, added: 0, removed: 0, sample: "" };
      cur.end = i;
      if (r.op === "add") cur.added += 1;
      else cur.removed += 1;
      if (!cur.sample && r.text.trim()) cur.sample = r.text.trim();
    }
    if (cur) blocks.push(cur);
    return blocks;
  }
  function splitRows(rows) {
    const out = [];
    let i = 0;
    while (i < rows.length) {
      const r = rows[i];
      if (r.op === "same") {
        out.push({ kind: "same", left: r, right: r });
        i += 1;
        continue;
      }
      const dels = [];
      const adds = [];
      while (i < rows.length && rows[i].op === "del") dels.push(rows[i++]);
      while (i < rows.length && rows[i].op === "add") adds.push(rows[i++]);
      const n = Math.max(dels.length, adds.length);
      for (let k = 0; k < n; k += 1) {
        const l = dels[k];
        const rr = adds[k];
        out.push({ kind: l && rr ? "modify" : l ? "del" : "add", left: l, right: rr });
      }
    }
    return out;
  }
  var HOST_ID = "diffs-work-inline";
  function styles() {
    return `
#${HOST_ID}{position:fixed;right:16px;bottom:16px;z-index:2147483646;width:min(980px,calc(100vw - 32px));
  max-height:min(78vh,760px);display:flex;flex-direction:column;font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;
  color:#e6edf3;background:#0d1117;border:1px solid #30363d;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden}
#${HOST_ID} .hd{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #30363d;background:#161b22}
#${HOST_ID} .ttl{font-weight:500;font-size:12.5px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${HOST_ID} .stat{font-size:11.5px;color:#8b949e}
#${HOST_ID} .add{color:#3fb950}#${HOST_ID} .del{color:#f85149}
#${HOST_ID} button{font:inherit;color:#c9d1d9;background:#21262d;border:1px solid #30363d;border-radius:6px;padding:2px 8px;cursor:pointer}
#${HOST_ID} button:hover{background:#30363d}
#${HOST_ID} button.on{background:#30363d;color:#fff}
#${HOST_ID} .wrap{display:flex;min-height:0;flex:1}
#${HOST_ID} .bd{overflow:auto;padding:4px 0;min-width:0;flex:1}
#${HOST_ID} .side{display:flex;min-height:0;flex:1}
#${HOST_ID} .col{min-width:0;flex:1;overflow:auto}
#${HOST_ID} .col+.col{border-left:1px solid #21262d}
#${HOST_ID} .r{display:flex;white-space:pre;padding:0 8px}
#${HOST_ID} .r.flash{outline:1px solid #58a6ff;outline-offset:-1px}
#${HOST_ID} .n{width:32px;flex:none;text-align:right;padding-right:8px;color:#6e7681;user-select:none}
#${HOST_ID} .s{width:12px;flex:none;color:#6e7681}
#${HOST_ID} .t{flex:1;overflow-wrap:anywhere;white-space:pre-wrap}
#${HOST_ID} .r.a{background:rgba(63,185,80,.12)}
#${HOST_ID} .r.d{background:rgba(248,81,73,.12)}
#${HOST_ID} .r.m{background:rgba(210,153,34,.10)}
#${HOST_ID} .w-ins{background:rgba(63,185,80,.30);border-radius:2px}
#${HOST_ID} .w-del{background:rgba(248,81,73,.30);border-radius:2px;text-decoration:line-through}
#${HOST_ID} .lst{width:220px;flex:none;border-left:1px solid #30363d;overflow:auto;background:#0f141a}
#${HOST_ID} .lst .li{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #1b2129;border-radius:0;padding:5px 8px;font-size:11.5px;color:#8b949e}
#${HOST_ID} .lst .li:hover{background:#161b22}
#${HOST_ID} .lst .li.on{background:#1c2430;color:#e6edf3}
#${HOST_ID} .lst .li b{color:#c9d1d9;font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${HOST_ID} .ft{display:flex;align-items:center;gap:8px;padding:6px 12px;border-top:1px solid #30363d;background:#161b22;font-size:11.5px;color:#8b949e}
#${HOST_ID} .ft a{color:#58a6ff;text-decoration:none}
.host{all:initial}
@media (max-width:720px){#${HOST_ID} .lst{display:none}#${HOST_ID} .col+.col{border-left:1px solid #30363d}}
`;
  }
  function filler(doc2) {
    const el = doc2.createElement("div");
    el.className = "r";
    el.textContent = " ";
    return el;
  }
  function renderLine(doc2, row, file, keyPrefix) {
    const el = doc2.createElement("div");
    el.className = "r" + (row.op === "add" ? " a" : row.op === "del" ? " d" : "");
    el.dataset.key = keyPrefix;
    const no = doc2.createElement("span");
    no.className = "n";
    no.textContent = row.op === "add" ? String(row.newNo ?? "") : String(row.oldNo ?? "");
    const sign = doc2.createElement("span");
    sign.className = "s";
    sign.textContent = row.op === "add" ? "+" : row.op === "del" ? "-" : " ";
    const text = doc2.createElement("span");
    text.className = "t";
    if (row.segs && row.op !== "same") {
      for (const s of row.segs) {
        const span = doc2.createElement("span");
        span.className = s.op === "ins" ? "w-ins" : s.op === "del" ? "w-del" : "";
        appendHighlighted(doc2, span, s.text, file);
        text.append(span);
      }
    } else {
      appendHighlighted(doc2, text, row.text || " ", file);
    }
    el.append(no, sign, text);
    return el;
  }
  function appendHighlighted(doc2, host, source, file) {
    let tokens = [];
    try {
      tokens = highlightPanelLine(source, file);
    } catch {
      tokens = [];
    }
    if (!tokens.length) {
      host.textContent = source;
      return;
    }
    for (const t of tokens) {
      if (!t.kind) {
        host.append(doc2.createTextNode(t.text));
        continue;
      }
      const span = doc2.createElement("span");
      const colour = PANEL_TOKEN_COLOUR[t.kind];
      if (colour) {
        span.style.color = colour.colour;
        if (colour.italic) span.style.fontStyle = "italic";
      }
      span.textContent = t.text;
      host.append(span);
    }
  }
  function showPanel(diff, doc2 = document) {
    doc2.getElementById(HOST_ID)?.remove();
    const rows = lineDiff(diff.oldText, diff.newText);
    for (const r of rows) if (r.op === "del") r.segs = void 0;
    const blocks = changeBlocks(rows);
    for (const b of blocks) {
      const dels = rows.slice(b.start, b.end + 1).filter((r) => r.op === "del");
      const adds = rows.slice(b.start, b.end + 1).filter((r) => r.op === "add");
      const n = Math.min(dels.length, adds.length);
      for (let k = 0; k < n; k += 1) {
        const segs = inlineSegments(dels[k].text, adds[k].text);
        dels[k].segs = segs.filter((s) => s.op !== "ins");
        adds[k].segs = segs.filter((s) => s.op !== "del");
      }
    }
    const added = rows.filter((r) => r.op === "add").length;
    const removed = rows.filter((r) => r.op === "del").length;
    const file = diff.filename || diff.label || "file.txt";
    const host = doc2.createElement("div");
    host.id = HOST_ID;
    host.className = "host";
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-label", "diffs.work");
    const style = doc2.createElement("style");
    style.textContent = styles();
    const head = doc2.createElement("div");
    head.className = "hd";
    const title = doc2.createElement("span");
    title.className = "ttl";
    title.textContent = diff.label || "\u5BF9\u6BD4";
    const counts = doc2.createElement("span");
    counts.className = "stat";
    counts.innerHTML = `<span class="add">+${added}</span> <span class="del">-${removed}</span> \xB7 ${blocks.length} \u5904\u6539\u52A8`;
    const prev = doc2.createElement("button");
    prev.textContent = "\u4E0A\u4E00\u5904";
    prev.title = "\u4E0A\u4E00\u5904\u6539\u52A8 (p)";
    const next = doc2.createElement("button");
    next.textContent = "\u4E0B\u4E00\u5904";
    next.title = "\u4E0B\u4E00\u5904\u6539\u52A8 (n)";
    const splitBtn = doc2.createElement("button");
    splitBtn.textContent = "\u5DE6\u53F3\u5E76\u6392";
    splitBtn.title = "\u5207\u6362\u5355\u680F / \u53CC\u680F";
    const close = doc2.createElement("button");
    close.textContent = "\u5173\u95ED";
    close.onclick = () => host.remove();
    head.append(title, counts, prev, next, splitBtn, close);
    const wrap = doc2.createElement("div");
    wrap.className = "wrap";
    const body = doc2.createElement("div");
    body.className = "bd";
    const list = doc2.createElement("div");
    list.className = "lst";
    wrap.append(body, list);
    let split = false;
    let active = -1;
    const flash = (el) => {
      el?.scrollIntoView({ block: "center" });
      if (!el) return;
      el.classList.add("flash");
      setTimeout(() => el.classList.remove("flash"), 900);
    };
    const renderBody = () => {
      body.textContent = "";
      const shown = rows.slice(0, MAX_ROWS);
      if (!split) {
        for (let i = 0; i < shown.length; i += 1) body.append(renderLine(doc2, shown[i], file, `r${i}`));
        return;
      }
      const pairs = splitRows(shown);
      const left = doc2.createElement("div");
      left.className = "col";
      const right = doc2.createElement("div");
      right.className = "col";
      for (const p of pairs) {
        left.append(p.left ? renderLine(doc2, p.left, file, `l${p.left.oldNo ?? ""}`) : filler(doc2));
        right.append(p.right ? renderLine(doc2, p.right, file, `r${p.right.newNo ?? ""}`) : filler(doc2));
      }
      const side = doc2.createElement("div");
      side.className = "side";
      side.append(left, right);
      body.append(side);
    };
    const focusBlock = (idx) => {
      if (!blocks.length) return;
      active = (idx + blocks.length) % blocks.length;
      const b = blocks[active];
      const target = body.querySelector(`[data-key="r${b.start}"], [data-key="l${rows[b.start].oldNo ?? ""}"]`);
      flash(target ?? body.querySelector(".r"));
      for (const el of Array.from(list.querySelectorAll(".li"))) el.classList.toggle("on", Number(el.dataset.i) === active);
      list.querySelector(`.li[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
    };
    const renderList = () => {
      list.textContent = "";
      if (!blocks.length) {
        const ok = doc2.createElement("div");
        ok.className = "li";
        ok.textContent = "\u4E24\u7248\u5185\u5BB9\u4E00\u81F4";
        list.append(ok);
        return;
      }
      blocks.forEach((b, i) => {
        const li = doc2.createElement("button");
        li.className = "li" + (i === active ? " on" : "");
        li.dataset.i = String(i);
        li.innerHTML = `<span class="add">+${b.added}</span> <span class="del">-${b.removed}</span>`;
        const b2 = doc2.createElement("b");
        b2.textContent = b.sample || `\u7B2C ${b.start + 1} \u884C`;
        li.append(b2);
        li.onclick = () => focusBlock(i);
        list.append(li);
      });
    };
    splitBtn.onclick = () => {
      split = !split;
      splitBtn.classList.toggle("on", split);
      splitBtn.textContent = split ? "\u5355\u680F" : "\u5DE6\u53F3\u5E76\u6392";
      renderBody();
    };
    prev.onclick = () => focusBlock(active < 0 ? blocks.length - 1 : active - 1);
    next.onclick = () => focusBlock(active < 0 ? 0 : active + 1);
    host.addEventListener("keydown", (e) => {
      if (e.key === "n") next.click();
      if (e.key === "p") prev.click();
      if (e.key === "Escape") host.remove();
    });
    renderBody();
    renderList();
    const foot = doc2.createElement("div");
    foot.className = "ft";
    foot.textContent = "\u6587\u4EF6\u4E0D\u51FA\u8FD9\u53F0\u673A\u5668 \xB7 n / p \u5207\u6362\u6539\u52A8";
    if (diff.localUrl) {
      const link = doc2.createElement("a");
      link.href = diff.localUrl;
      link.target = "_blank";
      link.rel = "noreferrer";
      link.textContent = "\u5728\u5B8C\u6574\u89C6\u56FE\u91CC\u6253\u5F00 \u2197";
      foot.append(link);
    }
    if (rows.length > MAX_ROWS) {
      const more = doc2.createElement("span");
      more.textContent = `\xB7 \u4EC5\u663E\u793A\u524D ${MAX_ROWS} \u884C\uFF08\u5171 ${rows.length} \u884C\uFF09`;
      foot.append(more);
    }
    host.append(style, head, wrap, foot);
    try {
      doc2.body.append(host);
    } catch (e) {
      throw new Error("inline panel: could not attach (" + String(e).slice(0, 120) + ")");
    }
    if (!doc2.getElementById(HOST_ID)) {
      doc2.documentElement.setAttribute("data-diffs-work-panel", "detached");
    } else {
      doc2.documentElement.setAttribute("data-diffs-work-panel", "attached");
    }
    return () => host.remove();
  }

  // plugins/chrome/src/github-diff.ts
  var TEXT_CELL = "td.diff-text-cell";
  var LEFT = "left-side-diff-cell";
  var RIGHT = "right-side-diff-cell";
  function readRow(row) {
    const cell = row.querySelector(TEXT_CELL);
    if (cell === null) return null;
    const cls = cell.className;
    const raw = cell.textContent ?? "";
    const text = raw.startsWith("+") || raw.startsWith("-") ? raw.slice(1) : raw;
    if (!cls.includes(LEFT) && !cls.includes(RIGHT)) return { element: row, side: "hunk", text: raw.trim() };
    if (cls.includes(LEFT) && !cls.includes(RIGHT)) return { element: row, side: "old", text };
    if (raw.startsWith("+")) return { element: row, side: "new", text };
    if (raw.startsWith("-")) return { element: row, side: "old", text };
    return { element: row, side: "context", text };
  }
  function readRows(doc2) {
    const out = [];
    for (const row of doc2.querySelectorAll("tr.diff-line-row")) {
      const read = readRow(row);
      if (read !== null) out.push(read);
    }
    return out;
  }
  function pairRuns(rows) {
    const pairs = [];
    let removed = [];
    let added = [];
    const flush = () => {
      if (removed.length > 0 && added.length > 0) {
        const width = Math.min(removed.length, added.length);
        for (let i = 0; i < width; i += 1) pairs.push({ removed: [removed[i]], added: [added[i]] });
      }
      removed = [];
      added = [];
    };
    for (const row of rows) {
      if (row.side === "old") {
        if (added.length > 0) flush();
        removed.push(row);
        continue;
      }
      if (row.side === "new") {
        added.push(row);
        continue;
      }
      flush();
    }
    flush();
    return pairs;
  }
  function collapseLineNumbers(cell) {
    const row = cell.closest?.("tr");
    const numbers = [...row?.querySelectorAll("td.diff-line-number") ?? []];
    const keep = numbers[numbers.length - 1];
    for (const n of numbers.slice(0, -1)) {
      const tag = n.querySelector(".diffs-work-move");
      if (tag && keep) keep.appendChild(tag);
      n.style.display = "none";
    }
  }
  var INLINE_MARK = "data-diffs-work-inline";
  function inlineChars(before, after) {
    const a = Array.from(before), b = Array.from(after);
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i2 = n - 1; i2 >= 0; i2 -= 1) {
      for (let j2 = m - 1; j2 >= 0; j2 -= 1) {
        dp[i2][j2] = a[i2] === b[j2] ? dp[i2 + 1][j2 + 1] + 1 : Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
      }
    }
    const parts = [];
    const push = (op, ch) => {
      const last = parts[parts.length - 1];
      if (last && last.op === op) last.text += ch;
      else parts.push({ text: ch, op });
    };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        push("same", a[i]);
        i += 1;
        j += 1;
        continue;
      }
      if (/[0-9]/.test(a[i]) && /[0-9]/.test(b[j])) {
        let oa = "", ob = "";
        while (i < n && /[0-9]/.test(a[i])) oa += a[i++];
        while (j < m && /[0-9]/.test(b[j])) ob += b[j++];
        push("del", oa);
        push("ins", ob);
        continue;
      }
      if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]);
      else push("ins", b[j++]);
    }
    while (i < n) push("del", a[i++]);
    while (j < m) push("ins", b[j++]);
    return parts;
  }
  function paintInline(cell, before, after, note) {
    if (cell.hasAttribute(INLINE_MARK)) return;
    const inner = cell.querySelector(".diff-text-inner") ?? cell;
    const parts = inlineChars(before, after);
    const ins = /* @__PURE__ */ new Set();
    const dels = /* @__PURE__ */ new Map();
    let pos = 0;
    for (const part of parts) {
      if (part.op === "same") pos += part.text.length;
      else if (part.op === "ins") {
        for (let k = 0; k < part.text.length; k += 1) ins.add(pos++);
      } else {
        dels.set(pos, (dels.get(pos) ?? "") + part.text);
      }
    }
    const walker = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const totalLen = nodes.reduce((sum, n) => sum + n.data.length, 0);
    let offset = 0;
    let tailAppended = false;
    for (const node of nodes) {
      const len = node.data.length;
      const frag = document.createDocumentFragment();
      let run = "";
      let runOp = "same";
      const flush = () => {
        if (!run) return;
        if (runOp === "ins") {
          const mark = document.createElement("span");
          mark.className = "diffs-work-ins";
          mark.textContent = run;
          frag.appendChild(mark);
        } else frag.appendChild(document.createTextNode(run));
        run = "";
      };
      for (let k = 0; k < len; k += 1) {
        const at = offset + k;
        const deleted = dels.get(at);
        if (deleted) {
          flush();
          const mark = document.createElement("span");
          mark.className = "diffs-work-del";
          mark.textContent = deleted;
          frag.appendChild(mark);
        }
        const op = ins.has(at) ? "ins" : "same";
        if (op !== runOp) {
          flush();
          runOp = op;
        }
        run += node.data[k];
      }
      flush();
      const tail = dels.get(offset + len);
      if (tail && !tailAppended && offset + len === totalLen) {
        tailAppended = true;
        const mark = document.createElement("span");
        mark.className = "diffs-work-del";
        mark.textContent = tail;
        frag.appendChild(mark);
      }
      node.parentNode?.replaceChild(frag, node);
      offset += len;
    }
    if (note) {
      const tag = document.createElement("span");
      tag.className = "diffs-work-note";
      tag.textContent = note;
      inner.appendChild(tag);
    }
    collapseLineNumbers(cell);
    cell.setAttribute(INLINE_MARK, "1");
  }
  function noteFor(before, after) {
    if (before.trim() === after.trim()) return "moved";
    const decl = (t) => t.match(/(?:function|def|fn|func)\s+([A-Za-z_$][\w$]*)/)?.[1] ?? null;
    const oldName = decl(before), newName = decl(after);
    if (oldName && newName && oldName !== newName) return "renamed";
    if (!oldName && newName) return "extracted";
    if (oldName && !newName) return "inlined";
    const norm = (t) => t.replace(/[\s;,'"`(){}|<>=]/g, "");
    if (norm(before) === norm(after)) return "reformatted";
    const ta = before.match(/\S+/g) ?? [], tb = after.match(/\S+/g) ?? [];
    if (ta.length === tb.length) {
      const diff = ta.map((t, i) => t === tb[i] ? null : [t, tb[i]]).filter(Boolean);
      if (diff.length === 1) {
        const [a, b] = diff[0];
        if (/^[A-Za-z_$][\w$]*$/.test(a) && /^[A-Za-z_$][\w$]*$/.test(b)) return "renamed";
      }
    }
    return "";
  }
  function annotateGithubDiff(doc2) {
    const rows = readRows(doc2);
    const { movedOld, movedNew } = detectMoves(rows);
    const originOf = /* @__PURE__ */ new Map();
    for (const [el, text] of movedOld) {
      const row = rows.find((r) => r.element === el);
      const n = row ? lineNumber(row) : null;
      if (n !== null) originOf.set(text, n);
    }
    const consumedOld = /* @__PURE__ */ new Set();
    for (const [el, text] of movedNew) {
      for (const [oldEl, oldText] of movedOld) {
        if (oldText === text && !consumedOld.has(oldEl)) {
          consumedOld.add(oldEl);
          oldEl.remove?.();
          break;
        }
      }
      const row = rows.find((r) => r.element === el);
      if (row) paintMove(row, originOf.get(text) ?? null);
    }
    const movedElements = /* @__PURE__ */ new Set([...movedOld.keys(), ...movedNew.keys()]);
    let annotated = 0;
    for (const pair of pairRuns(rows)) {
      const sameText = pair.removed[0]?.text.trim() === pair.added[0]?.text.trim();
      if (sameText && (movedElements.has(pair.removed[0]?.element) || movedElements.has(pair.added[0]?.element))) continue;
      const before = pair.removed[0]?.element.querySelector(TEXT_CELL);
      const after = pair.added[0]?.element.querySelector(TEXT_CELL);
      if (!before || !after) continue;
      if (after.hasAttribute(INLINE_MARK)) continue;
      try {
        paintInline(after, pair.removed[0].text, pair.added[0].text, noteFor(pair.removed[0].text, pair.added[0].text));
      } catch (e) {
        console.warn("diffs.work: skipped one inline row", e);
      }
      pair.removed[0].element.remove?.();
      annotated += 1;
    }
    return annotated;
  }
  function detectMoves(rows) {
    const removed = rows.filter((r) => r.side === "old");
    const added = rows.filter((r) => r.side === "new");
    const usedNew = /* @__PURE__ */ new Set();
    const movedOld = /* @__PURE__ */ new Map();
    const movedNew = /* @__PURE__ */ new Map();
    for (const old of removed) {
      const key = old.text.trim();
      if (!key) continue;
      const match = added.find((n) => !usedNew.has(n) && n.text.trim() === key);
      if (!match) continue;
      usedNew.add(match);
      movedOld.set(old.element, key);
      movedNew.set(match.element, key);
    }
    return { movedOld, movedNew };
  }
  function lineNumber(row) {
    const cell = row.element.querySelector("td.diff-line-number");
    const n = Number((cell?.textContent ?? "").trim());
    return Number.isFinite(n) && n > 0 ? n : null;
  }
  function paintMove(row, fromLine) {
    const tr = row.element;
    if (tr.hasAttribute("data-diffs-work-move")) return;
    tr.setAttribute("data-diffs-work-move", "1");
    const cell = tr.querySelector("td.diff-line-number");
    if (cell) collapseLineNumbers(cell);
    if (cell && fromLine !== null) {
      const tag = document.createElement("span");
      tag.className = "diffs-work-move";
      tag.textContent = `moved \u2190 ${fromLine}`;
      cell.appendChild(tag);
    }
  }
  var GITHUB_STYLES = `
.diffs-work-word{background:rgba(255,129,130,.35);border-radius:2px;outline:1px solid rgba(255,129,130,.5)}
.diff-line-row .diffs-work-word{position:relative}
.diffs-work-body{font:inherit;white-space:inherit;letter-spacing:inherit}
.diffs-work-del{background:rgba(255,46,63,.25);border-radius:2px;text-decoration:line-through;text-decoration-color:rgba(255,46,63,.7);font:inherit;white-space:inherit}
.diffs-work-ins{background:rgba(7,196,128,.25);border-radius:2px;font:inherit;white-space:inherit}
.diffs-work-note{margin-left:10px;color:#6a737d;font:11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:nowrap;vertical-align:baseline}
tr[data-diffs-work-move]{background:rgba(167,139,250,.10)!important}
tr[data-diffs-work-move] .diffs-work-move{margin-left:8px;color:#8b949e;font:11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:nowrap}
`;
  function isGithubDiffPage(url) {
    try {
      const parsed = new URL(url);
      if (parsed.hostname !== "github.com") return false;
      return /\/(commit|compare|pull)\//.test(parsed.pathname) || /\/(files|changes)$/.test(parsed.pathname);
    } catch {
      return false;
    }
  }

  // plugins/chrome/src/github-data.ts
  function readDiffEntries(doc2, captured) {
    const script = doc2.querySelector('script[data-target="react-app.embeddedData"]');
    const raw = captured ?? script?.textContent;
    if (!raw) return [];
    try {
      const data = JSON.parse(raw);
      const list = data?.payload?.commitRoute?.diffEntryData ?? [];
      return list.filter((e) => Array.isArray(e.diffLines) && e.diffLines.length);
    } catch {
      return [];
    }
  }
  function inlineChars2(before, after) {
    const a = Array.from(before), b = Array.from(after);
    const n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i2 = n - 1; i2 >= 0; i2 -= 1)
      for (let j2 = m - 1; j2 >= 0; j2 -= 1)
        dp[i2][j2] = a[i2] === b[j2] ? dp[i2 + 1][j2 + 1] + 1 : Math.max(dp[i2 + 1][j2], dp[i2][j2 + 1]);
    const out = [];
    const push = (op, ch) => {
      const last = out[out.length - 1];
      if (last && last.op === op) last.text += ch;
      else out.push({ text: ch, op });
    };
    let i = 0, j = 0;
    while (i < n && j < m) {
      if (a[i] === b[j]) {
        push("same", a[i++]);
        j += 1;
        continue;
      }
      if (/[0-9]/.test(a[i]) && /[0-9]/.test(b[j])) {
        let oa = "", ob = "";
        while (i < n && /[0-9]/.test(a[i])) oa += a[i++];
        while (j < m && /[0-9]/.test(b[j])) ob += b[j++];
        push("del", oa);
        push("ins", ob);
        continue;
      }
      if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]);
      else push("ins", b[j++]);
    }
    while (i < n) push("del", a[i++]);
    while (j < m) push("ins", b[j++]);
    return out;
  }
  var STYLE = `
.diffs-work-data{max-width:100%;margin:12px 0;border:1px solid #30363d;border-radius:6px;overflow:hidden;background:#0d1117;color:#e6edf3;font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.diffs-work-data header{padding:8px 12px;background:#161b22;border-bottom:1px solid #30363d;font-weight:600}
.diffs-work-data table{border-collapse:collapse;width:100%}
.diffs-work-data td{padding:0 10px;white-space:pre-wrap;vertical-align:top}
.diffs-work-data .no{width:46px;color:#6e7681;text-align:right;border-right:1px solid #21262d;user-select:none}
.diffs-work-data .del{background:rgba(255,46,63,.25);text-decoration:line-through;text-decoration-color:rgba(255,46,63,.7);border-radius:2px}
.diffs-work-data .ins{background:rgba(7,196,128,.28);border-radius:2px}
.diffs-work-data .note{color:#8b949e;font:11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:nowrap;margin-left:10px}
.diffs-work-data .del-row{background:rgba(255,46,63,.06)}
.diffs-work-data .ins-row{background:rgba(7,196,128,.06)}`;
  function fillHtml(cell, html, plain, parts) {
    if (html) {
      try {
        cell.innerHTML = html.replace(/^[+\-]/, "");
      } catch {
        cell.textContent = plain;
      }
    } else cell.textContent = plain;
    cell.querySelector(".diff-text-marker")?.remove();
    const text = cell.textContent ?? "";
    const ins = /* @__PURE__ */ new Set();
    const dels = /* @__PURE__ */ new Map();
    let pos = 0;
    for (const p of parts) {
      if (p.op === "same") pos += p.text.length;
      else if (p.op === "ins") for (let k = 0; k < p.text.length; k += 1) ins.add(pos++);
      else dels.set(pos, (dels.get(pos) ?? "") + p.text);
    }
    const walker = doc.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
    const nodes = [];
    while (walker.nextNode()) nodes.push(walker.currentNode);
    const total = nodes.reduce((s, n) => s + n.data.length, 0);
    let offset = 0, tail = false;
    for (const node of nodes) {
      const len = node.data.length;
      const frag = doc.createDocumentFragment();
      let run = "", op = "same";
      const flush = () => {
        if (!run) return;
        if (op === "ins") {
          const s = doc.createElement("span");
          s.className = "ins";
          s.textContent = run;
          frag.appendChild(s);
        } else frag.appendChild(doc.createTextNode(run));
        run = "";
      };
      for (let k = 0; k < len; k += 1) {
        const at = offset + k;
        const deleted = dels.get(at);
        if (deleted) {
          flush();
          const s = doc.createElement("span");
          s.className = "del";
          s.textContent = deleted;
          frag.appendChild(s);
        }
        const next = ins.has(at) ? "ins" : "same";
        if (next !== op) {
          flush();
          op = next;
        }
        run += node.data[k];
      }
      flush();
      const endDel = dels.get(offset + len);
      if (endDel && !tail && offset + len === total) {
        tail = true;
        const s = doc.createElement("span");
        s.className = "del";
        s.textContent = endDel;
        frag.appendChild(s);
      }
      node.parentNode?.replaceChild(frag, node);
      offset += len;
    }
    if (!text) cell.textContent = plain;
  }
  var doc;
  async function renderDataPanel(documentRef, captured) {
    doc = documentRef;
    let raw = captured ?? doc.querySelector('script[data-target="react-app.embeddedData"]')?.textContent ?? null;
    if (!raw) {
      try {
        const html = await fetch(location.href).then((r) => r.text());
        raw = html.match(/data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/)?.[1] ?? null;
      } catch {
      }
    }
    const entries = readDiffEntries(doc, raw);
    if (!entries.length) return 0;
    let style = doc.querySelector("style[data-diffs-work-data-style]");
    if (!style) {
      style = doc.createElement("style");
      style.setAttribute("data-diffs-work-data-style", "1");
      style.textContent = STYLE;
      doc.head.appendChild(style);
    }
    if (doc.querySelector(".diffs-work-data")) return entries.length;
    const panel = doc.createElement("div");
    panel.className = "diffs-work-data";
    for (const entry of entries) {
      const head = doc.createElement("header");
      head.textContent = entry.path;
      panel.appendChild(head);
      const table = doc.createElement("table");
      const pending = [];
      const flush = () => {
        const dels = pending.filter((l) => l.type === "DELETION");
        const adds = pending.filter((l) => l.type === "ADDITION");
        const width = Math.min(dels.length, adds.length);
        for (let i = 0; i < width; i += 1) {
          const before = dels[i].text.replace(/^-/, ""), after = adds[i].text.replace(/^\+/, "");
          const parts = inlineChars2(before, after);
          const tr = doc.createElement("tr");
          const no = doc.createElement("td");
          no.className = "no";
          no.textContent = String(adds[i].right ?? dels[i].right ?? "");
          const cell = doc.createElement("td");
          fillHtml(cell, adds[i].html, after, parts);
          const note = doc.createElement("span");
          note.className = "note";
          note.textContent = before.trim() === after.trim() ? "moved" : /^[A-Za-z_$][\w$]*$/.test(before.trim()) ? "renamed" : "";
          cell.appendChild(note);
          tr.append(no, cell);
          table.appendChild(tr);
        }
        for (const l of dels.slice(width)) {
          const tr = doc.createElement("tr");
          tr.className = "del-row";
          const no = doc.createElement("td");
          no.className = "no";
          no.textContent = String(l.left ?? "");
          const cell = doc.createElement("td");
          cell.textContent = l.text.replace(/^-/, "");
          tr.append(no, cell);
          table.appendChild(tr);
        }
        for (const l of adds.slice(width)) {
          const tr = doc.createElement("tr");
          tr.className = "ins-row";
          const no = doc.createElement("td");
          no.className = "no";
          no.textContent = String(l.right ?? "");
          const cell = doc.createElement("td");
          cell.textContent = l.text.replace(/^\+/, "");
          tr.append(no, cell);
          table.appendChild(tr);
        }
        pending.length = 0;
      };
      for (const line of entry.diffLines) {
        if (line.type === "HUNK") {
          flush();
          continue;
        }
        if (line.type === "DELETION" || line.type === "ADDITION") pending.push(line);
        else {
          flush();
          const tr = doc.createElement("tr");
          const no = doc.createElement("td");
          no.className = "no";
          no.textContent = String(line.right ?? "");
          const cell = doc.createElement("td");
          cell.textContent = line.text.replace(/^ /, "");
          tr.append(no, cell);
          table.appendChild(tr);
        }
      }
      flush();
      panel.appendChild(table);
    }
    const anchor = doc.querySelector("table.diff-table");
    (anchor?.parentNode ?? doc.body).insertBefore(panel, anchor ?? null);
    return entries.length;
  }

  // plugins/chrome/src/content.ts
  (() => {
    const state = { selections: [] };
    document.documentElement?.setAttribute("data-diffs-work", "1");
    document.addEventListener("mouseup", () => {
      const text = String(window.getSelection?.() ?? "").trim();
      if (text.length < 2) return;
      if (state.selections[1] === text) return;
      state.selections = [state.selections[1], text].filter((v) => Boolean(v)).slice(-2);
    });
    chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
      if (msg?.type === "content:selections") {
        sendResponse({ ok: true, selections: state.selections });
      }
      if (msg?.type === "content:showPair" && msg.oldText && msg.newText) {
        showPanel({
          oldText: String(msg.oldText),
          newText: String(msg.newText),
          label: String(msg.label ?? "\u5BF9\u6BD4"),
          localUrl: typeof msg.localUrl === "string" ? msg.localUrl : void 0
        });
        sendResponse({ ok: true, inline: true });
      }
      return false;
    });
    if (true) {
      const style = document.createElement("style");
      style.textContent = GITHUB_STYLES;
      (document.head ?? document.documentElement)?.appendChild(style);
      const run = () => {
        try {
          annotateGithubDiff(document);
          void renderDataPanel(document);
        } catch (e) {
          console.warn("diffs.work: annotation pass skipped", e);
        }
      };
      run();
      const observer = new MutationObserver(() => run());
      observer.observe(document.body, { childList: true, subtree: true });
      window.addEventListener("turbo:load", run);
      window.addEventListener("pjax:end", run);
    }
    const ASK = "diffs-work:pair:request";
    const ANSWER = "diffs-work:pair:response";
    window.addEventListener("message", (event) => {
      if (event.source !== window) return;
      const data = event.data;
      if (!data || data.type !== ASK || typeof data.id !== "string") return;
      const key = `pair:${data.id}`;
      chrome.storage.local.get([key], (store) => {
        const pair = store[key];
        window.postMessage({ type: ANSWER, id: data.id, pair: pair ?? null }, "*");
      });
    });
  })();
})();
