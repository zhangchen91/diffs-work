#!/usr/bin/env node

// plugins/claude-code/src/bin.ts
import path7 from "node:path";
import { fileURLToPath as fileURLToPath3 } from "node:url";

// plugins/claude-code/src/index.ts
import { existsSync as existsSync3 } from "node:fs";
import { copyFileSync as copyFileSync2 } from "node:fs";
import path6 from "node:path";

// node_modules/.pnpm/fflate@0.8.3/node_modules/fflate/esm/index.mjs
import { createRequire } from "module";
var require2 = createRequire("/");
var _a;
var Worker;
var isMarkedAsUntransferable;
try {
  _a = require2("worker_threads"), Worker = _a.Worker, isMarkedAsUntransferable = _a.isMarkedAsUntransferable;
} catch (e) {
}
var u8 = Uint8Array;
var u16 = Uint16Array;
var i32 = Int32Array;
var fleb = new u8([
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  0,
  1,
  1,
  1,
  1,
  2,
  2,
  2,
  2,
  3,
  3,
  3,
  3,
  4,
  4,
  4,
  4,
  5,
  5,
  5,
  5,
  0,
  /* unused */
  0,
  0,
  /* impossible */
  0
]);
var fdeb = new u8([
  0,
  0,
  0,
  0,
  1,
  1,
  2,
  2,
  3,
  3,
  4,
  4,
  5,
  5,
  6,
  6,
  7,
  7,
  8,
  8,
  9,
  9,
  10,
  10,
  11,
  11,
  12,
  12,
  13,
  13,
  /* unused */
  0,
  0
]);
var clim = new u8([16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15]);
var freb = function(eb, start) {
  var b = new u16(31);
  for (var i2 = 0; i2 < 31; ++i2) {
    b[i2] = start += 1 << eb[i2 - 1];
  }
  var r = new i32(b[30]);
  for (var i2 = 1; i2 < 30; ++i2) {
    for (var j = b[i2]; j < b[i2 + 1]; ++j) {
      r[j] = j - b[i2] << 5 | i2;
    }
  }
  return { b, r };
};
var _a = freb(fleb, 2);
var fl = _a.b;
var revfl = _a.r;
fl[28] = 258, revfl[258] = 28;
var _b = freb(fdeb, 0);
var fd = _b.b;
var revfd = _b.r;
var rev = new u16(32768);
for (i = 0; i < 32768; ++i) {
  x = (i & 43690) >> 1 | (i & 21845) << 1;
  x = (x & 52428) >> 2 | (x & 13107) << 2;
  x = (x & 61680) >> 4 | (x & 3855) << 4;
  rev[i] = ((x & 65280) >> 8 | (x & 255) << 8) >> 1;
}
var x;
var i;
var hMap = (function(cd, mb, r) {
  var s = cd.length;
  var i2 = 0;
  var l = new u16(mb);
  for (; i2 < s; ++i2) {
    if (cd[i2])
      ++l[cd[i2] - 1];
  }
  var le = new u16(mb);
  for (i2 = 1; i2 < mb; ++i2) {
    le[i2] = le[i2 - 1] + l[i2 - 1] << 1;
  }
  var co;
  if (r) {
    co = new u16(1 << mb);
    var rvb = 15 - mb;
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        var sv = i2 << 4 | cd[i2];
        var r_1 = mb - cd[i2];
        var v = le[cd[i2] - 1]++ << r_1;
        for (var m = v | (1 << r_1) - 1; v <= m; ++v) {
          co[rev[v] >> rvb] = sv;
        }
      }
    }
  } else {
    co = new u16(s);
    for (i2 = 0; i2 < s; ++i2) {
      if (cd[i2]) {
        co[i2] = rev[le[cd[i2] - 1]++] >> 15 - cd[i2];
      }
    }
  }
  return co;
});
var flt = new u8(288);
for (i = 0; i < 144; ++i)
  flt[i] = 8;
var i;
for (i = 144; i < 256; ++i)
  flt[i] = 9;
var i;
for (i = 256; i < 280; ++i)
  flt[i] = 7;
var i;
for (i = 280; i < 288; ++i)
  flt[i] = 8;
var i;
var fdt = new u8(32);
for (i = 0; i < 32; ++i)
  fdt[i] = 5;
var i;
var flrm = /* @__PURE__ */ hMap(flt, 9, 1);
var fdrm = /* @__PURE__ */ hMap(fdt, 5, 1);
var max = function(a) {
  var m = a[0];
  for (var i2 = 1; i2 < a.length; ++i2) {
    if (a[i2] > m)
      m = a[i2];
  }
  return m;
};
var bits = function(d, p, m) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8) >> (p & 7) & m;
};
var bits16 = function(d, p) {
  var o = p / 8 | 0;
  return (d[o] | d[o + 1] << 8 | d[o + 2] << 16) >> (p & 7);
};
var shft = function(p) {
  return (p + 7) / 8 | 0;
};
var slc = function(v, s, e) {
  if (s == null || s < 0)
    s = 0;
  if (e == null || e > v.length)
    e = v.length;
  return new u8(v.subarray(s, e));
};
var ec = [
  "unexpected EOF",
  "invalid block type",
  "invalid length/literal",
  "invalid distance",
  "stream finished",
  "no stream handler",
  ,
  // determined by compression function
  "no callback",
  "invalid UTF-8 data",
  "extra field too long",
  "date not in range 1980-2099",
  "filename too long",
  "stream finishing",
  "invalid zip data"
  // determined by unknown compression method
];
var err = function(ind, msg, nt) {
  var e = new Error(msg || ec[ind]);
  e.code = ind;
  if (Error.captureStackTrace)
    Error.captureStackTrace(e, err);
  if (!nt)
    throw e;
  return e;
};
var inflt = function(dat, st, buf, dict) {
  var sl = dat.length, dl = dict ? dict.length : 0;
  if (!sl || st.f && !st.l)
    return buf || new u8(0);
  var noBuf = !buf;
  var resize = noBuf || st.i != 2;
  var noSt = st.i;
  if (noBuf)
    buf = new u8(sl * 3);
  var cbuf = function(l2) {
    var bl = buf.length;
    if (l2 > bl) {
      var nbuf = new u8(Math.max(bl * 2, l2));
      nbuf.set(buf);
      buf = nbuf;
    }
  };
  var final = st.f || 0, pos = st.p || 0, bt = st.b || 0, lm = st.l, dm = st.d, lbt = st.m, dbt = st.n;
  var tbts = sl * 8;
  do {
    if (!lm) {
      final = bits(dat, pos, 1);
      var type = bits(dat, pos + 1, 3);
      pos += 3;
      if (!type) {
        var s = shft(pos) + 4, l = dat[s - 4] | dat[s - 3] << 8, t = s + l;
        if (t > sl) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + l);
        buf.set(dat.subarray(s, t), bt);
        st.b = bt += l, st.p = pos = t * 8, st.f = final;
        continue;
      } else if (type == 1)
        lm = flrm, dm = fdrm, lbt = 9, dbt = 5;
      else if (type == 2) {
        var hLit = bits(dat, pos, 31) + 257, hcLen = bits(dat, pos + 10, 15) + 4;
        var tl = hLit + bits(dat, pos + 5, 31) + 1;
        pos += 14;
        var ldt = new u8(tl);
        var clt = new u8(19);
        for (var i2 = 0; i2 < hcLen; ++i2) {
          clt[clim[i2]] = bits(dat, pos + i2 * 3, 7);
        }
        pos += hcLen * 3;
        var clb = max(clt), clbmsk = (1 << clb) - 1;
        var clm = hMap(clt, clb, 1);
        for (var i2 = 0; i2 < tl; ) {
          var r = clm[bits(dat, pos, clbmsk)];
          pos += r & 15;
          var s = r >> 4;
          if (s < 16) {
            ldt[i2++] = s;
          } else {
            var c = 0, n = 0;
            if (s == 16)
              n = 3 + bits(dat, pos, 3), pos += 2, c = ldt[i2 - 1];
            else if (s == 17)
              n = 3 + bits(dat, pos, 7), pos += 3;
            else if (s == 18)
              n = 11 + bits(dat, pos, 127), pos += 7;
            while (n--)
              ldt[i2++] = c;
          }
        }
        var lt = ldt.subarray(0, hLit), dt = ldt.subarray(hLit);
        lbt = max(lt);
        dbt = max(dt);
        lm = hMap(lt, lbt, 1);
        dm = hMap(dt, dbt, 1);
      } else
        err(1);
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
    }
    if (resize)
      cbuf(bt + 131072);
    var lms = (1 << lbt) - 1, dms = (1 << dbt) - 1;
    var lpos = pos;
    for (; ; lpos = pos) {
      var c = lm[bits16(dat, pos) & lms], sym = c >> 4;
      pos += c & 15;
      if (pos > tbts) {
        if (noSt)
          err(0);
        break;
      }
      if (!c)
        err(2);
      if (sym < 256)
        buf[bt++] = sym;
      else if (sym == 256) {
        lpos = pos, lm = null;
        break;
      } else {
        var add = sym - 254;
        if (sym > 264) {
          var i2 = sym - 257, b = fleb[i2];
          add = bits(dat, pos, (1 << b) - 1) + fl[i2];
          pos += b;
        }
        var d = dm[bits16(dat, pos) & dms], dsym = d >> 4;
        if (!d)
          err(3);
        pos += d & 15;
        var dt = fd[dsym];
        if (dsym > 3) {
          var b = fdeb[dsym];
          dt += bits16(dat, pos) & (1 << b) - 1, pos += b;
        }
        if (pos > tbts) {
          if (noSt)
            err(0);
          break;
        }
        if (resize)
          cbuf(bt + 131072);
        var end = bt + add;
        if (bt < dt) {
          var shift = dl - dt, dend = Math.min(dt, end);
          if (shift + bt < 0)
            err(3);
          for (; bt < dend; ++bt)
            buf[bt] = dict[shift + bt];
        }
        for (; bt < end; ++bt)
          buf[bt] = buf[bt - dt];
      }
    }
    st.l = lm, st.p = lpos, st.b = bt, st.f = final;
    if (lm)
      final = 1, st.m = lbt, st.d = dm, st.n = dbt;
  } while (!final);
  return bt != buf.length && noBuf ? slc(buf, 0, bt) : buf.subarray(0, bt);
};
var et = /* @__PURE__ */ new u8(0);
var b2 = function(d, b) {
  return d[b] | d[b + 1] << 8;
};
var b4 = function(d, b) {
  return (d[b] | d[b + 1] << 8 | d[b + 2] << 16 | d[b + 3] << 24) >>> 0;
};
var b8 = function(d, b) {
  return b4(d, b) + b4(d, b + 4) * 4294967296;
};
function inflateSync(data, opts) {
  return inflt(data, { i: 2 }, opts && opts.out, opts && opts.dictionary);
}
var td = typeof TextDecoder != "undefined" && /* @__PURE__ */ new TextDecoder();
var tds = 0;
try {
  td.decode(et, { stream: true });
  tds = 1;
} catch (e) {
}
var dutf8 = function(d) {
  for (var r = "", i2 = 0; ; ) {
    var c = d[i2++];
    var eb = (c > 127) + (c > 223) + (c > 239);
    if (i2 + eb > d.length)
      return { s: r, r: slc(d, i2 - 1) };
    if (!eb)
      r += String.fromCharCode(c);
    else if (eb == 3) {
      c = ((c & 15) << 18 | (d[i2++] & 63) << 12 | (d[i2++] & 63) << 6 | d[i2++] & 63) - 65536, r += String.fromCharCode(55296 | c >> 10, 56320 | c & 1023);
    } else if (eb & 1)
      r += String.fromCharCode((c & 31) << 6 | d[i2++] & 63);
    else
      r += String.fromCharCode((c & 15) << 12 | (d[i2++] & 63) << 6 | d[i2++] & 63);
  }
};
function strFromU8(dat, latin1) {
  if (latin1) {
    var r = "";
    for (var i2 = 0; i2 < dat.length; i2 += 16384)
      r += String.fromCharCode.apply(null, dat.subarray(i2, i2 + 16384));
    return r;
  } else if (td) {
    return td.decode(dat);
  } else {
    var _a2 = dutf8(dat), s = _a2.s, r = _a2.r;
    if (r.length)
      err(8);
    return s;
  }
}
var slzh = function(d, b) {
  return b + 30 + b2(d, b + 26) + b2(d, b + 28);
};
var zh = function(d, b, z) {
  var fnl = b2(d, b + 28), efl = b2(d, b + 30), fn = strFromU8(d.subarray(b + 46, b + 46 + fnl), !(b2(d, b + 8) & 2048)), es = b + 46 + fnl;
  var _a2 = z64hs(d, es, efl, z, b4(d, b + 20), b4(d, b + 24), b4(d, b + 42)), sc = _a2[0], su = _a2[1], off = _a2[2];
  return [b2(d, b + 10), sc, su, fn, es + efl + b2(d, b + 32), off];
};
var z64hs = function(d, b, l, z, sc, su, off) {
  var nsc = sc == 4294967295, nsu = su == 4294967295, noff = off == 4294967295, e = b + l;
  var nf = nsc + nsu + noff;
  if (z && nf) {
    for (; b + 4 < e; b += 4 + b2(d, b + 2)) {
      if (b2(d, b) == 1) {
        return [
          nsc ? b8(d, b + 4 + 8 * nsu) : sc,
          nsu ? b8(d, b + 4) : su,
          noff ? b8(d, b + 4 + 8 * (nsu + nsc)) : off,
          1
        ];
      }
    }
    if (z < 2)
      err(13);
  }
  return [sc, su, off, 0];
};
function unzipSync(data, opts) {
  var files = {};
  var e = data.length - 22;
  for (; b4(data, e) != 101010256; --e) {
    if (!e || data.length - e > 65558)
      err(13);
  }
  ;
  var c = b2(data, e + 8);
  if (!c)
    return {};
  var o = b4(data, e + 16);
  var z = b4(data, e - 20) == 117853008;
  if (z) {
    var ze = b4(data, e - 12);
    z = b4(data, ze) == 101075792;
    if (z) {
      c = b4(data, ze + 32);
      o = b4(data, ze + 48);
    }
  }
  var fltr = opts && opts.filter;
  for (var i2 = 0; i2 < c; ++i2) {
    var _a2 = zh(data, o, z), c_2 = _a2[0], sc = _a2[1], su = _a2[2], fn = _a2[3], no = _a2[4], off = _a2[5], b = slzh(data, off);
    o = no;
    if (!fltr || fltr({
      name: fn,
      size: sc,
      originalSize: su,
      compression: c_2
    })) {
      if (!c_2)
        files[fn] = slc(data, b, b + sc);
      else if (c_2 == 8)
        files[fn] = inflateSync(data.subarray(b, b + sc), { out: new u8(su) });
      else
        err(14, "unknown compression type " + c_2);
    }
  }
  return files;
}

// packages/core-xlsx/src/zip.ts
function readZip(bytes) {
  return unzipSync(bytes);
}
function readText(files, path8) {
  const f = files[path8];
  return f ? strFromU8(f) : null;
}
function resolvePath(baseDir, target) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = `${baseDir}/${target}`.split("/");
  const out = [];
  for (const part of parts) {
    if (!part || part === ".") continue;
    if (part === "..") out.pop();
    else out.push(part);
  }
  return out.join("/");
}

// packages/core-ooxml/src/index.ts
function decodeEntities(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
}
function docxParagraphs(xml) {
  const out = [];
  for (const p of xml.matchAll(/<w:p\b[^>]*>([\s\S]*?)<\/w:p>/g)) {
    const body = p[1] ?? "";
    if (/<w:pPr>[\s\S]*?<w:del\b/.test(body)) continue;
    const text = [...body.matchAll(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g)].map((m) => decodeEntities(m[1])).join("");
    out.push(text);
  }
  return out;
}
function pptxSlides(files) {
  const names = Object.keys(files).filter((n) => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => Number(/(\d+)/.exec(a)?.[1] ?? 0) - Number(/(\d+)/.exec(b)?.[1] ?? 0));
  return names.map((part) => {
    const xml = readText(files, part) ?? "";
    const paragraphs = [...xml.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)].map((p) => [...(p[1] ?? "").matchAll(/<a:t\b[^>]*>([\s\S]*?)<\/a:t>/g)].map((t) => decodeEntities(t[1])).join("")).filter((t) => t.length > 0);
    return { part, paragraphs };
  });
}
function lcs(a, b) {
  const n = a.length;
  const m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i3 = n - 1; i3 >= 0; i3 -= 1) {
    for (let j2 = m - 1; j2 >= 0; j2 -= 1) {
      dp[i3][j2] = a[i3] === b[j2] ? dp[i3 + 1][j2 + 1] + 1 : Math.max(dp[i3 + 1][j2], dp[i3][j2 + 1]);
    }
  }
  const pairs = [];
  let i2 = 0;
  let j = 0;
  while (i2 < n && j < m) {
    if (a[i2] === b[j]) {
      pairs.push([i2, j]);
      i2 += 1;
      j += 1;
    } else if (dp[i2 + 1][j] >= dp[i2][j + 1]) i2 += 1;
    else j += 1;
  }
  return pairs;
}
function segmentsOf(oldText, newText) {
  const a = oldText.match(/\S+\s*/g) ?? [];
  const b = newText.match(/\S+\s*/g) ?? [];
  const keep = new Set(lcs(a, b).map(([i2]) => i2));
  const out = [];
  const bKeep = new Set(lcs(a, b).map(([, j]) => j));
  let ai = 0;
  let bi = 0;
  while (ai < a.length || bi < b.length) {
    if (ai < a.length && !keep.has(ai)) {
      out.push({ op: "del", text: a[ai++] });
    } else if (bi < b.length && !bKeep.has(bi)) {
      out.push({ op: "ins", text: b[bi++] });
    } else {
      out.push({ op: "same", text: a[ai++] });
      bi += 1;
    }
  }
  return out.filter((s) => s.text.length > 0);
}
function diffParagraphs(part, oldParas, newParas) {
  const pairs = lcs(oldParas, newParas);
  const out = [];
  let oi = 0;
  let ni = 0;
  for (const [pi, pj] of [...pairs, [oldParas.length, newParas.length]]) {
    const dels = oldParas.slice(oi, pi);
    const ins = newParas.slice(ni, pj);
    const used = /* @__PURE__ */ new Set();
    for (const d of dels) {
      const cand = ins.findIndex((x2, k) => !used.has(k) && similarity(d, x2) >= 0.5);
      if (cand >= 0) {
        used.add(cand);
        out.push({
          part,
          old: d,
          new: ins[cand],
          paired: true,
          segments: segmentsOf(d, ins[cand]),
          oldIndex: oi + dels.indexOf(d),
          newIndex: ni + cand
        });
      } else {
        out.push({ part, old: d, oldIndex: oi + dels.indexOf(d) });
      }
    }
    ins.forEach((x2, k) => {
      if (!used.has(k)) out.push({ part, new: x2, newIndex: ni + k });
    });
    oi = pi + 1;
    ni = pj + 1;
  }
  return out;
}
function similarity(a, b) {
  const aw = a.match(/\S+/g) ?? [];
  const bw = b.match(/\S+/g) ?? [];
  if (!aw.length || !bw.length) return 0;
  const shared = lcs(aw, bw).length;
  return shared / Math.max(aw.length, bw.length);
}
function diffDocx(oldBytes, newBytes) {
  const a = readZip(oldBytes);
  const b = readZip(newBytes);
  const oldXml = readText(a, "word/document.xml") ?? "";
  const newXml = readText(b, "word/document.xml") ?? "";
  const oldParagraphs = docxParagraphs(oldXml);
  const paragraphs = docxParagraphs(newXml);
  const revisions = diffParagraphs("word/document.xml", oldParagraphs, paragraphs);
  return summarize("docx", revisions, paragraphs, oldParagraphs);
}
function diffPptx(oldBytes, newBytes) {
  const a = readZip(oldBytes);
  const b = readZip(newBytes);
  const oldSlides = pptxSlides(a);
  const newSlides = pptxSlides(b);
  const revisions = [];
  const max2 = Math.max(oldSlides.length, newSlides.length);
  for (let i2 = 0; i2 < max2; i2 += 1) {
    const o = oldSlides[i2];
    const n = newSlides[i2];
    if (!o && n) {
      for (const p of n.paragraphs) revisions.push({ part: n.part, new: p });
      continue;
    }
    if (o && !n) {
      for (const p of o.paragraphs) revisions.push({ part: o.part, old: p });
      continue;
    }
    if (!o || !n) continue;
    revisions.push(...diffParagraphs(n.part, o.paragraphs, n.paragraphs));
  }
  return summarize("pptx", revisions, newSlides.flatMap((s) => s.paragraphs), oldSlides.flatMap((s) => s.paragraphs));
}
function summarize(kind, revisions, paragraphs, oldParagraphs) {
  const inserted = revisions.filter((r) => r.new != null && r.old == null).length;
  const deleted = revisions.filter((r) => r.old != null && r.new == null).length;
  const edited = revisions.filter((r) => r.old != null && r.new != null).length;
  return {
    kind,
    added: inserted,
    removed: deleted,
    summary: `${inserted} insertion(s) / ${deleted} deletion(s) / ${edited} edit(s) across ${new Set(revisions.map((r) => r.part)).size || 1} part(s)`,
    revisions,
    paragraphs,
    oldParagraphs
  };
}

// packages/core-xlsx/src/read.ts
var COL_RE = /^\$?([A-Z]{1,3})\$?(\d+)$/;
function colToNum(col) {
  let n = 0;
  for (const ch of col) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n;
}
function numToCol(n) {
  let s = "";
  while (n > 0) {
    const r = (n - 1) % 26;
    s = String.fromCharCode(65 + r) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
function parseRef(ref) {
  const m = COL_RE.exec(ref.replace(/([A-Z]+)(\d+)/, "$1$2"));
  if (!m) return null;
  return { col: colToNum(m[1]), row: Number(m[2]) };
}
function unescapeXml(s) {
  return s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d))).replace(/&amp;/g, "&");
}
function richText(body) {
  const clean = body.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "");
  const parts = [...clean.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => m[1]);
  return unescapeXml(parts.join(""));
}
function attr(tag, name) {
  const m = new RegExp(`\\b${name}="([^"]*)"`).exec(tag);
  return m ? unescapeXml(m[1]) : void 0;
}
function isDateFormat(code) {
  const c = code.replace(/"[^"]*"/g, "").replace(/\[[^\]]*\]/g, "").replace(/\\./g, "");
  return /[ymdhs]/i.test(c) && !/^[#0.,%E+\- ]+$/.test(c);
}
function formatNumber(n, code) {
  if (isDateFormat(code)) {
    const ms = Math.round(n * 86400) * 1e3;
    const d = new Date(Date.UTC(1899, 11, 30) + ms);
    const y = d.getUTCFullYear();
    const mo = String(d.getUTCMonth() + 1).padStart(2, "0");
    const da = String(d.getUTCDate()).padStart(2, "0");
    const hh = d.getUTCHours();
    const mm = d.getUTCMinutes();
    const hasTime = /[hs]/i.test(code) && !/^[ymd\-/. ]+$/i.test(code);
    return hasTime ? `${y}-${mo}-${da} ${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}` : `${y}-${mo}-${da}`;
  }
  if (/%/.test(code)) return `${(n * 100).toFixed(Math.min(digitsOf(code), 4))}%`;
  const decimals = digitsOf(code);
  const fixed = Number.isInteger(n) && decimals === 0 ? String(n) : n.toFixed(decimals);
  return /#,##0/.test(code) ? Number(fixed).toLocaleString("en-US", { maximumFractionDigits: 10 }) : fixed;
}
function digitsOf(code) {
  const m = /\.([0#]+)/.exec(code.replace(/"[^"]*"/g, ""));
  return m ? m[1].length : 0;
}
var BUILTIN_DATE_FORMATS = /* @__PURE__ */ new Set([14, 15, 16, 17, 18, 19, 20, 21, 22, 27, 30, 36, 45, 46, 47, 50, 57]);
function readStyles(files) {
  const xml = readText(files, "xl/styles.xml");
  if (!xml) return [];
  const custom = /* @__PURE__ */ new Map();
  const numFmts = xml.slice(xml.indexOf("<numFmts"), xml.indexOf("</numFmts") + 10);
  for (const m of numFmts.matchAll(/<numFmt\b([^>]*)\/?>/g)) {
    const id = Number(attr(m[1], "numFmtId"));
    const code = attr(m[1], "formatCode") ?? "";
    if (Number.isFinite(id)) custom.set(id, code);
  }
  const cellXfs = xml.slice(xml.indexOf("<cellXfs"), xml.indexOf("</cellXfs") + 11);
  const out = [];
  for (const m of cellXfs.matchAll(/<xf\b([^>]*?)(\/>|>)/g)) {
    const id = Number(attr(m[1], "numFmtId") ?? 0);
    const code = custom.get(id) ?? (BUILTIN_DATE_FORMATS.has(id) ? "yyyy-mm-dd" : "general");
    out.push({ numFmt: code });
  }
  return out;
}
function readSharedStrings(files) {
  const xml = readText(files, "xl/sharedStrings.xml");
  if (!xml) return [];
  const out = [];
  for (const m of xml.matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)) out.push(richText(m[1]));
  return out;
}
function readSheetMetas(files) {
  const wb = readText(files, "xl/workbook.xml") ?? "";
  const pr = /date1904="(1|true)"/i.test(wb);
  const rels = readText(files, "xl/_rels/workbook.xml.rels") ?? "";
  const relMap = /* @__PURE__ */ new Map();
  for (const m of rels.matchAll(/<Relationship\b([^>]*)\/?>/g)) {
    const id = attr(m[1], "Id");
    const target = attr(m[1], "Target");
    if (id && target) relMap.set(id, target);
  }
  const sheets = [];
  for (const m of wb.matchAll(/<sheet\b([^>]*)\/?>/g)) {
    const name = attr(m[1], "name") ?? `Sheet${sheets.length + 1}`;
    const rid = attr(m[1], "r:id") ?? attr(m[1], "id") ?? "";
    const stateRaw = attr(m[1], "state") ?? "visible";
    const state = stateRaw === "hidden" || stateRaw === "veryHidden" ? stateRaw : "visible";
    const target = relMap.get(rid) ?? `worksheets/sheet${sheets.length + 1}.xml`;
    sheets.push({ name, path: resolvePath("xl", target), state });
  }
  return { sheets, date1904: pr };
}
function readSheetXml(xml, shared, styles, meta, index) {
  const cells = /* @__PURE__ */ new Map();
  let maxRow = 0;
  let maxCol = 0;
  for (const m of xml.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = m[1];
    const body = m[2] ?? "";
    const ref = attr(attrs, "r") ?? "";
    const pos = parseRef(ref);
    if (!pos) continue;
    const t = attr(attrs, "t") ?? "n";
    const s = Number(attr(attrs, "s") ?? 0);
    const fmt = styles[s]?.numFmt ?? "general";
    const fMatch = /<f\b([^>]*)>([\s\S]*?)<\/f>/.exec(body) ?? /<f\b([^>]*)\/>/.exec(body);
    const vMatch = /<v>([\s\S]*?)<\/v>/.exec(body);
    const isMatch = /<is>([\s\S]*?)<\/is>/.exec(body);
    const raw = vMatch ? unescapeXml(vMatch[1]) : isMatch ? richText(isMatch[1]) : "";
    let kind = "n";
    let text = "";
    let num;
    if (isMatch || t === "inlineStr") {
      kind = "s";
      text = isMatch ? richText(isMatch[1]) : raw;
    } else if (t === "s") {
      kind = "s";
      text = shared[Number(raw)] ?? "";
    } else if (t === "str") {
      kind = "s";
      text = raw;
    } else if (t === "b") {
      kind = "b";
      text = raw === "1" ? "TRUE" : "FALSE";
    } else if (t === "e") {
      kind = "e";
      text = raw;
    } else if (t === "d") {
      kind = "s";
      text = raw;
    } else if (raw !== "") {
      const n = Number(raw);
      num = n;
      text = Number.isFinite(n) ? formatNumber(n, fmt) : raw;
    }
    if (fMatch && kind === "n") kind = "f";
    if (!raw && !fMatch) continue;
    const cell = {
      ref: numToCol(pos.col) + pos.row,
      row: pos.row,
      col: pos.col,
      text,
      kind,
      ...num !== void 0 ? { num } : {},
      ...fMatch ? { formula: unescapeXml(fMatch[2] ?? "") } : {}
    };
    const key = cell.ref;
    cells.set(key, cell);
    if (pos.row > maxRow) maxRow = pos.row;
    if (pos.col > maxCol) maxCol = pos.col;
  }
  const merges = [];
  for (const m of xml.matchAll(/<mergeCell\b([^>]*)\/?>/g)) {
    const ref = attr(m[1], "ref");
    if (ref) merges.push(ref);
  }
  return { name: meta.name, index, state: meta.state, cells, merges, maxRow, maxCol };
}
function readWorkbook(bytes) {
  const files = readZip(bytes);
  const { sheets: metas, date1904 } = readSheetMetas(files);
  const shared = readSharedStrings(files);
  const styles = readStyles(files);
  const sheets = [];
  metas.forEach((meta, i2) => {
    const xml = readText(files, meta.path);
    if (xml == null) {
      sheets.push({ name: meta.name, index: i2, state: meta.state, cells: /* @__PURE__ */ new Map(), merges: [], maxRow: 0, maxCol: 0 });
      return;
    }
    sheets.push(readSheetXml(xml, shared, styles, meta, i2));
  });
  return { sheets, date1904, names: metas.map((m) => m.name) };
}

// packages/diff-core/src/index.ts
var DEFAULT_CONTEXT = 3;
function diffLines(a, b) {
  const n = a.length;
  const m = b.length;
  let start = 0;
  while (start < n && start < m && a[start] === b[start]) start++;
  let endA = n;
  let endB = m;
  while (endA > start && endB > start && a[endA - 1] === b[endB - 1]) {
    endA--;
    endB--;
  }
  const ops = [];
  for (let i2 = 0; i2 < start; i2++) ops.push({ op: "equal", value: i2 });
  const A = a.slice(start, endA);
  const B = b.slice(start, endB);
  const na = A.length;
  const nb = B.length;
  if (na && nb) {
    const dp = Array.from({ length: na + 1 }, () => new Array(nb + 1).fill(0));
    for (let i3 = na - 1; i3 >= 0; i3--) {
      for (let j2 = nb - 1; j2 >= 0; j2--) {
        dp[i3][j2] = A[i3] === B[j2] ? dp[i3 + 1][j2 + 1] + 1 : Math.max(dp[i3 + 1][j2], dp[i3][j2 + 1]);
      }
    }
    let i2 = 0;
    let j = 0;
    while (i2 < na && j < nb) {
      if (A[i2] === B[j]) {
        ops.push({ op: "equal", value: start + i2 });
        i2++;
        j++;
      } else if (dp[i2 + 1][j] >= dp[i2][j + 1]) {
        ops.push({ op: "delete", value: start + i2 });
        i2++;
      } else {
        ops.push({ op: "insert", value: start + j });
        j++;
      }
    }
    while (i2 < na) ops.push({ op: "delete", value: start + i2++ });
    while (j < nb) ops.push({ op: "insert", value: start + j++ });
  } else {
    for (let i2 = 0; i2 < na; i2++) ops.push({ op: "delete", value: start + i2 });
    for (let j = 0; j < nb; j++) ops.push({ op: "insert", value: start + j });
  }
  for (let k = 0; k < n - endA; k++) ops.push({ op: "equal", value: endA + k });
  return ops;
}
function buildHunks(a, b, context = DEFAULT_CONTEXT) {
  const ops = diffLines(a, b);
  const rows = [];
  let oldLine = 1;
  let newLine = 1;
  for (const op of ops) {
    if (op.op === "equal") {
      rows.push({ kind: "equal", text: a[op.value], oldLine, newLine });
      oldLine++;
      newLine++;
    } else if (op.op === "delete") {
      rows.push({ kind: "delete", text: a[op.value], oldLine, newLine: null });
      oldLine++;
    } else {
      rows.push({ kind: "insert", text: b[op.value], oldLine: null, newLine });
      newLine++;
    }
  }
  const changed = rows.map((r, i2) => r.kind === "equal" ? -1 : i2).filter((i2) => i2 >= 0);
  if (!changed.length) return [];
  const groups = [];
  let start = Math.max(0, changed[0] - context);
  let end = Math.min(rows.length - 1, changed[0] + context);
  for (const idx of changed.slice(1)) {
    if (idx - context <= end + 1) {
      end = Math.min(rows.length - 1, idx + context);
    } else {
      groups.push([start, end]);
      start = Math.max(0, idx - context);
      end = Math.min(rows.length - 1, idx + context);
    }
  }
  groups.push([start, end]);
  return groups.map(([s, e]) => {
    const lines = rows.slice(s, e + 1);
    const oldStart = lines.find((l) => l.oldLine !== null)?.oldLine ?? 0;
    const newStart = lines.find((l) => l.newLine !== null)?.newLine ?? 0;
    const oldLines = lines.filter((l) => l.oldLine !== null).length;
    const newLines = lines.filter((l) => l.newLine !== null).length;
    return {
      oldStart,
      oldLines,
      newStart,
      newLines,
      header: `@@ -${oldStart},${oldLines} +${newStart},${newLines} @@`,
      lines
    };
  });
}
function diffWords(a, b) {
  const tokenize = (s) => s.match(/[\u4e00-\u9fa5]|[A-Za-z0-9_]+|\s+|[^]/gu) ?? [];
  const ta = tokenize(a);
  const tb = tokenize(b);
  const ops = diffLines(ta, tb);
  const merged = [];
  for (const op of ops) {
    const text = op.op === "insert" ? tb[op.value] : ta[op.value];
    const last = merged[merged.length - 1];
    if (last && last.op === op.op) last.text += text;
    else merged.push({ op: op.op, text });
  }
  return merged;
}
function stats(hunks) {
  let added = 0;
  let removed = 0;
  for (const h of hunks) {
    for (const l of h.lines) {
      if (l.kind === "insert") added++;
      else if (l.kind === "delete") removed++;
    }
  }
  return { added, removed, hunks: hunks.length };
}

// packages/core-xlsx/src/diff.ts
var MAX_CHANGES_PER_SHEET = 2e3;
function brief(c) {
  if (!c) return void 0;
  return {
    text: c.text,
    ...c.formula ? { formula: c.formula } : {},
    ...c.num !== void 0 ? { num: c.num } : {}
  };
}
function sameCell(a, b) {
  if (a.text !== b.text) return false;
  return true;
}
function diffSheets(a, b) {
  const name = (b ?? a).name;
  const out = {
    name,
    status: "same",
    added: 0,
    removed: 0,
    modified: 0,
    formulaOnly: 0,
    changes: [],
    maxRow: Math.max(a?.maxRow ?? 0, b?.maxRow ?? 0),
    maxCol: Math.max(a?.maxCol ?? 0, b?.maxCol ?? 0)
  };
  if (!a) {
    out.status = "added";
    out.added = b.cells.size;
    for (const c of b.cells.values()) {
      out.changes.push({ ref: c.ref, op: "add", new: brief(c) });
      if (out.changes.length >= MAX_CHANGES_PER_SHEET) break;
    }
    return out;
  }
  if (!b) {
    out.status = "removed";
    out.removed = a.cells.size;
    for (const c of a.cells.values()) {
      out.changes.push({ ref: c.ref, op: "del", old: brief(c) });
      if (out.changes.length >= MAX_CHANGES_PER_SHEET) break;
    }
    return out;
  }
  const refs = /* @__PURE__ */ new Set([...a.cells.keys(), ...b.cells.keys()]);
  const sorted = [...refs].sort(byCell);
  for (const ref of sorted) {
    const ca = a.cells.get(ref);
    const cb = b.cells.get(ref);
    if (!ca && cb) {
      out.added++;
      push(out, { ref, op: "add", new: brief(cb) });
    } else if (ca && !cb) {
      out.removed++;
      push(out, { ref, op: "del", old: brief(ca) });
    } else if (ca && cb) {
      if (sameCell(ca, cb)) {
        if ((ca.formula ?? "") !== (cb.formula ?? "")) {
          out.formulaOnly++;
          push(out, { ref, op: "formula", old: brief(ca), new: brief(cb) });
        }
        continue;
      }
      out.modified++;
      push(out, { ref, op: "mod", old: brief(ca), new: brief(cb), inline: diffWords(ca.text, cb.text) });
    }
  }
  const changed = out.added + out.removed + out.modified > 0;
  if (!changed && out.formulaOnly > 0) out.status = "changed";
  else out.status = changed ? "changed" : "same";
  return out;
}
function push(sheet, change) {
  if (sheet.changes.length >= MAX_CHANGES_PER_SHEET) {
    sheet.truncated = true;
    return;
  }
  sheet.changes.push(change);
}
function byCell(x2, y) {
  const px = /^([A-Z]+)(\d+)$/.exec(x2);
  const py = /^([A-Z]+)(\d+)$/.exec(y);
  if (!px || !py) return x2.localeCompare(y);
  const rowDiff = Number(px[2]) - Number(py[2]);
  return rowDiff !== 0 ? rowDiff : px[1].length - py[1].length || px[1].localeCompare(py[1]);
}
function diffWorkbooks(oldWb, newWb) {
  const warnings = [];
  const byName = new Map(newWb.sheets.map((s) => [s.name, s]));
  const seen = /* @__PURE__ */ new Set();
  const candidates = [];
  for (const a of oldWb.sheets) {
    const b = byName.get(a.name);
    if (b) seen.add(b.name);
    candidates.push({ a, b });
  }
  for (let i2 = 0; i2 < candidates.length; i2++) {
    const { a, b } = candidates[i2];
    if (b) continue;
    const nb = newWb.sheets[i2];
    if (nb && !seen.has(nb.name)) {
      seen.add(nb.name);
      candidates[i2] = { a, b: nb };
    }
  }
  const sheets = [];
  for (const { a, b } of candidates) {
    const d = diffSheets(a, b);
    if (b && b.name !== a.name) d.oldName = a.name;
    sheets.push(d);
    if (a.state !== "visible") warnings.push(`\u300C${a.name}\u300D\u5728\u7248\u672C 1 \u4E2D\u662F\u9690\u85CF\u8868`);
    if (b && b.state !== "visible") warnings.push(`\u300C${b.name}\u300D\u5728\u7248\u672C 2 \u4E2D\u662F\u9690\u85CF\u8868`);
  }
  for (const b of newWb.sheets) {
    if (seen.has(b.name)) continue;
    sheets.push(diffSheets(void 0, b));
    if (b.state !== "visible") warnings.push(`\u300C${b.name}\u300D\u5728\u7248\u672C 2 \u4E2D\u662F\u9690\u85CF\u8868`);
  }
  const renamed = new Set(sheets.filter((s) => s.oldName).map((s) => s.name));
  const orderA = oldWb.sheets.map((s) => s.name);
  const orderB = newWb.sheets.filter((s) => orderA.includes(s.name) || renamed.has(s.name)).map((s) => s.name);
  if (orderA.filter((n) => orderB.includes(n)).join("\0") !== orderB.join("\0")) {
    warnings.push("\u5DE5\u4F5C\u8868\u987A\u5E8F\u53D1\u751F\u4E86\u53D8\u5316\uFF08\u5BF9\u6BD4\u6309\u540D\u79F0\u5BF9\u9F50\uFF0C\u4E0D\u53D7\u987A\u5E8F\u5F71\u54CD\uFF09");
  }
  const totals = sheets.reduce(
    (acc, s) => {
      acc.added += s.added;
      acc.removed += s.removed;
      acc.modified += s.modified;
      acc.formulaOnly += s.formulaOnly;
      return acc;
    },
    { added: 0, removed: 0, modified: 0, formulaOnly: 0, sheets: sheets.length }
  );
  return {
    kind: "xlsx",
    sheets,
    totals,
    addedSheets: sheets.filter((s) => s.status === "added").map((s) => s.name),
    removedSheets: sheets.filter((s) => s.status === "removed").map((s) => s.name),
    warnings
  };
}
function summarizeXlsxDiff(d) {
  if (!d.totals.added && !d.totals.removed && !d.totals.modified) {
    return d.totals.formulaOnly ? `\u503C\u672A\u53D8\uFF0C${d.totals.formulaOnly} \u5904\u516C\u5F0F\u53D8\u5316` : "\u4E24\u4E2A\u5DE5\u4F5C\u7C3F\u5185\u5BB9\u4E00\u81F4";
  }
  const parts = [`+${d.totals.added} \u683C`, `-${d.totals.removed} \u683C`, `~${d.totals.modified} \u683C`];
  if (d.totals.formulaOnly) parts.push(`\u516C\u5F0F ${d.totals.formulaOnly}`);
  return `${d.totals.sheets} \u4E2A\u5DE5\u4F5C\u8868 \xB7 ${parts.join(" / ")}`;
}

// packages/core-xlsx/src/index.ts
function compareXlsx(oldBytes, newBytes) {
  const oldWb = readWorkbook(oldBytes);
  const newWb = readWorkbook(newBytes);
  const diff = diffWorkbooks(oldWb, newWb);
  return { oldWb, newWb, diff, summary: summarizeXlsxDiff(diff) };
}

// packages/diff-tool/src/tool-schema.ts
var DIFF_TOOL_NAME = "diff_compare";
var DIFF_TOOL_DESCRIPTION = "Compare two versions of a file on this machine and return what changed, deterministically. Use it before claiming work is done: the result is evidence, a summary is not. Supports code, Markdown, plain text, Word (.docx), Excel (.xlsx), PowerPoint (.pptx) and PDF. Everything runs locally; no file content is uploaded.";
var DIFF_TOOL_INPUT_SCHEMA = {
  type: "object",
  properties: {
    old: { type: "string", description: "Path to the before file, or the file plus a revision." },
    new: { type: "string", description: "Path to the after file. Omit when comparing a revision." },
    revision: {
      type: "string",
      description: "A git revision to compare `old` against instead of a second file (e.g. HEAD~1)."
    },
    cwd: { type: "string", description: "Working directory for relative paths." },
    context: { type: "number", description: "Unchanged rows to show around each change (0-20, default 3)." },
    maxHunks: { type: "number", description: "Maximum hunks to return (1-200, default 40)." },
    format: { type: "string", enum: ["json", "unified"], description: "`unified` also returns a patch." }
  },
  required: ["old"],
  additionalProperties: false
};
var DIFF_TOOL = {
  name: DIFF_TOOL_NAME,
  description: DIFF_TOOL_DESCRIPTION,
  inputSchema: DIFF_TOOL_INPUT_SCHEMA
};

// packages/diff-tool/src/index.ts
import { readFile as readFile2, stat } from "node:fs/promises";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import path4 from "node:path";

// packages/core-text/src/index.ts
function normalizeText(input) {
  return input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
}
function pairInline(hunks) {
  const inline = {};
  for (const h of hunks) {
    let i2 = 0;
    while (i2 < h.lines.length) {
      if (h.lines[i2].kind !== "delete") {
        i2++;
        continue;
      }
      const dels = [];
      while (i2 < h.lines.length && h.lines[i2].kind === "delete") dels.push(h.lines[i2++]);
      const ins = [];
      while (i2 < h.lines.length && h.lines[i2].kind === "insert") ins.push(h.lines[i2++]);
      const pairs = Math.min(dels.length, ins.length);
      for (let k = 0; k < pairs; k++) {
        inline[`${dels[k].oldLine}:${ins[k].newLine}`] = diffWords(dels[k].text, ins[k].text);
      }
    }
  }
  return inline;
}
function diffText(oldText, newText, context) {
  const a = normalizeText(oldText);
  const b = normalizeText(newText);
  const hunks = context === void 0 ? buildHunks(a, b) : buildHunks(a, b, context);
  const s = stats(hunks);
  return {
    kind: "text",
    hunks,
    added: s.added,
    removed: s.removed,
    oldLines: a.length,
    newLines: b.length,
    inline: pairInline(hunks)
  };
}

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
var DECL = /(?:^|\s)(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|def|fn|struct|enum|impl|func)\s+([A-Za-z_$][\w$]*)/;
function extractSymbols(lines) {
  const out = [];
  for (const line of lines) {
    const m = DECL.exec(line);
    if (m) out.push(m[1]);
  }
  return out;
}
function diffCode(oldCode, newCode, filename = "file.ts", context) {
  const base = diffText(oldCode, newCode, context);
  const lang = detectLanguage(filename);
  const removedLines = [];
  const addedLines = [];
  for (const h of base.hunks) {
    for (const l of h.lines) {
      if (l.kind === "delete") removedLines.push(l.text);
      if (l.kind === "insert") addedLines.push(l.text);
    }
  }
  return {
    ...base,
    kind: "code",
    language: lang.id,
    symbols: {
      removed: extractSymbols(removedLines),
      added: extractSymbols(addedLines)
    }
  };
}

// packages/dom-utils/src/files.ts
var EXT_FAMILY = {
  // Kept equal to the website's EXT_TO_FAMILY: the site, the local viewer, the CLI, the
  // plugin and the extension must answer the same family for the same extension. They had
  // drifted — .doc read as docx here and as an unreadable binary on the site.
  // Markdown
  markdown: "markdown",
  md: "markdown",
  mdx: "markdown",
  // Plain text
  cfg: "text",
  ini: "text",
  json: "text",
  jsonc: "text",
  jsonl: "text",
  log: "text",
  txt: "text",
  xml: "text",
  yaml: "text",
  yml: "text",
  // Code
  bash: "code",
  c: "code",
  cc: "code",
  cjs: "code",
  cpp: "code",
  cs: "code",
  css: "code",
  cts: "code",
  cxx: "code",
  dart: "code",
  go: "code",
  h: "code",
  hh: "code",
  hpp: "code",
  htm: "code",
  html: "code",
  hxx: "code",
  java: "code",
  js: "code",
  jsx: "code",
  kt: "code",
  kts: "code",
  less: "code",
  lua: "code",
  mjs: "code",
  mts: "code",
  php: "code",
  pl: "code",
  plist: "code",
  pm: "code",
  py: "code",
  pyi: "code",
  pyw: "code",
  r: "code",
  rb: "code",
  rs: "code",
  sass: "code",
  scala: "code",
  scss: "code",
  sh: "code",
  csv: "csv",
  tsv: "csv",
  sql: "code",
  svg: "svg",
  swift: "code",
  toml: "code",
  ts: "code",
  tsx: "code",
  vue: "code",
  xsd: "code",
  xsl: "code",
  zsh: "code",
  // Word
  docm: "docx",
  docx: "docx",
  // Excel
  xlsm: "xlsx",
  xlsx: "xlsx",
  // PowerPoint
  pptm: "pptx",
  pptx: "pptx",
  // Pre-2007 binaries (unreadable)
  doc: "legacy-office",
  ppt: "legacy-office",
  xls: "legacy-office",
  // PDF
  pdf: "pdf"
};
function extOf(filename) {
  return filename.split(".").pop()?.toLowerCase() ?? "";
}
function familyOf(filename) {
  return EXT_FAMILY[extOf(filename)] ?? "text";
}

// packages/diff-tool/src/rust-engine.ts
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
var cached;
function wasmCandidates() {
  const here = path.dirname(fileURLToPath(import.meta.url));
  return [
    path.resolve(here, "../engine/diffs-engine.wasm"),
    path.resolve(here, "../../../apps/website/public/engine/rules-core/diffs-engine.wasm"),
    path.resolve(here, "../../../apps/local/public/engine/rules-core/diffs-engine.wasm")
  ];
}
function kernel() {
  if (cached !== void 0) return cached;
  try {
    for (const file of wasmCandidates()) {
      try {
        const bytes = readFileSync(file);
        const mod = new WebAssembly.Module(bytes);
        const inst = new WebAssembly.Instance(mod, {});
        cached = inst.exports;
        return cached;
      } catch {
      }
    }
  } catch {
  }
  cached = null;
  return cached;
}
function call(ex, req) {
  const input = new TextEncoder().encode(JSON.stringify(req));
  const ptr = ex.diffs_alloc(input.length || 1);
  new Uint8Array(ex.memory.buffer, ptr, input.length).set(input);
  const out = ex.diffs_handle(ptr, input.length);
  if (!out) throw new Error("rules-core: no result");
  const len = ex.diffs_box_len(out);
  const text = new TextDecoder().decode(new Uint8Array(ex.memory.buffer, out + 4, len));
  ex.diffs_free(out, len + 4);
  ex.diffs_free(ptr, input.length || 1);
  return JSON.parse(text);
}
function semanticDiff(a, b, filename, context = 3) {
  const ex = kernel();
  if (!ex) return null;
  try {
    const r = call(ex, { cmd: "sem_diff", a, b, filename, context });
    return r?.error ? null : r;
  } catch {
    return null;
  }
}
function astDiff(a, b, filename) {
  const ex = kernel();
  if (!ex) return null;
  try {
    const r = call(ex, { cmd: "ast_diff", a, b, filename });
    return r?.error ? null : r;
  } catch {
    return null;
  }
}
function symbolTypes(files) {
  const ex = kernel();
  if (!ex) return null;
  try {
    const r = call(ex, { cmd: "symbols", files });
    return r?.error ? null : r;
  } catch {
    return null;
  }
}

// packages/diff-tool/src/reformatted.ts
function isReformatOnly(oldLines, newLines, oldRange, newRange) {
  const [os, oe] = oldRange;
  const [ns, ne] = newRange;
  const oldCount = oe - os + 1;
  const newCount = ne - ns + 1;
  if (oldCount <= 0 || newCount <= 0) return false;
  const strip = (lines, from, count) => lines.slice(from - 1, from - 1 + count).join("").replace(/[\s;,'"`]/g, "");
  const a = strip(oldLines, os, oldCount);
  const b = strip(newLines, ns, newCount);
  if (!a || a !== b) return false;
  return true;
}

// packages/diff-tool/src/renamed.ts
var IDENT = /[A-Za-z_$][\w$]*/g;
function namePattern(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return new RegExp(`(?<![\\w$])${escaped}(?![\\w$])`, "g");
}
function nameDelta(oldText, newText) {
  const count = (t) => {
    const m = /* @__PURE__ */ new Map();
    for (const n of t.match(IDENT) ?? []) m.set(n, (m.get(n) ?? 0) + 1);
    return m;
  };
  const before = count(oldText);
  const after = count(newText);
  const gone = [];
  const added = [];
  for (const [n, c] of before) {
    const d = c - (after.get(n) ?? 0);
    if (d > 0) gone.push(n);
  }
  for (const [n, c] of after) {
    const d = c - (before.get(n) ?? 0);
    if (d > 0) added.push(n);
  }
  return { gone, added };
}
function similarEnough(a, b) {
  const al = a.split("\n");
  const bl = b.split("\n");
  if (!al.length || !bl.length) return false;
  const counts = /* @__PURE__ */ new Map();
  for (const l of al) counts.set(l, (counts.get(l) ?? 0) + 1);
  let shared = 0;
  for (const l of bl) {
    const n = counts.get(l) ?? 0;
    if (n > 0) {
      shared += 1;
      counts.set(l, n - 1);
    }
  }
  return shared / Math.max(al.length, bl.length) >= 0.75;
}
function detectRename(oldText, newText, opts = {}) {
  if (oldText === newText) return null;
  const { gone, added } = nameDelta(oldText, newText);
  if (!gone.length || !added.length || gone.length !== added.length) return null;
  const candidates = [
    gone.map((g, i2) => ({ from: g, to: added[i2] })),
    gone.map((g, i2) => ({ from: g, to: added[added.length - 1 - i2] }))
  ];
  for (const pairs of candidates) {
    let out = oldText;
    for (const p of pairs) {
      out = out.replace(namePattern(p.from), `\0${p.to}\0`);
    }
    out = out.replace(/\u0000([\w$]+)\u0000/g, "$1");
    if (out === newText || !opts.strict && similarEnough(out, newText)) {
      return { from: pairs[0].from, to: pairs[0].to, all: pairs };
    }
  }
  return null;
}

// packages/diff-tool/src/extracted.ts
var DEF = [
  // Ruby writes `def price` with no parentheses; the C family and Python write `name(` or `name<`.
  /^(?:(?:export|public|private|protected|static|async|final|abstract)\s+)*(?:function|def|func|fn)\s+([A-Za-z_$][\w$]*)\s*(?:[(<]|$)/,
  /^(?:export\s+)?(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s*)?(?:function|\()/
];
function declaredFunctions(lines) {
  const out = /* @__PURE__ */ new Map();
  for (let i2 = 0; i2 < lines.length; i2 += 1) {
    const line = lines[i2] ?? "";
    let name = null;
    for (const re of DEF) {
      const m = re.exec(line.trimStart());
      if (m) {
        name = m[1] ?? null;
        break;
      }
    }
    if (!name) continue;
    const indent = line.length - line.trimStart().length;
    let end = i2;
    let depth = 0;
    let opened = false;
    for (let j = i2; j < lines.length; j += 1) {
      const l = lines[j] ?? "";
      for (const ch of l) {
        if (ch === "{") {
          depth += 1;
          opened = true;
        } else if (ch === "}") depth -= 1;
      }
      if (opened && depth <= 0) {
        end = j;
        break;
      }
      if (!opened) {
        if (j > i2 && l.trim()) {
          const ind = l.length - l.trimStart().length;
          if (ind <= indent && !/^[)}\]]/.test(l)) break;
        }
        end = j;
      } else {
        end = j;
      }
    }
    out.set(name, { start: i2, end, indent });
  }
  return out;
}
function bodyOf(lines, at) {
  return lines.slice(at.start + 1, at.end + 1).map((l) => l.trim()).filter((l) => l && l !== "}" && l !== "};" && l !== "end");
}
function calls(text, name) {
  const paren = new RegExp(`(?<![\\w$.])${name}\\s*\\(`);
  if (paren.test(text)) return true;
  const bare = new RegExp(`(?<![\\w$.])${name}(?![\\w$(])`, "g");
  let m;
  while (m = bare.exec(text)) {
    const lineStart = text.lastIndexOf("\n", m.index) + 1;
    const before = text.slice(lineStart, m.index);
    if (/\b(?:def|function|fn|func)\s+$/.test(before)) continue;
    return true;
  }
  return false;
}
function detectExtracted(oldText, newText) {
  if (oldText === newText) return null;
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const before = declaredFunctions(oldLines);
  const after = declaredFunctions(newLines);
  const fresh = [...after.keys()].filter((n) => !before.has(n));
  if (!fresh.length) return null;
  const oldTrimmed = new Set(oldLines.map((l) => l.trim()).filter(Boolean));
  for (const helper of fresh) {
    const at = after.get(helper);
    const body = bodyOf(newLines, at);
    if (body.length < 1) continue;
    const similar = (a, b) => {
      const ta = a.match(/\S+/g) ?? [], tb = b.match(/\S+/g) ?? [];
      if (!ta.length || !tb.length) return false;
      const setB = new Set(tb);
      return ta.filter((t) => setB.has(t)).length / Math.max(ta.length, tb.length) >= 0.6;
    };
    const fromOld = body.filter((l) => oldTrimmed.has(l) || [...oldTrimmed].some((o) => similar(o, l))).length;
    if (fromOld / body.length < 0.5) continue;
    if (calls(newText.replace(newLines.slice(at.start, at.end + 1).join("\n"), ""), helper)) {
      const anyCaller = [...before.keys()][0];
      if (anyCaller) return { helper, caller: anyCaller };
    }
    for (const caller of before.keys()) {
      const a = before.get(caller);
      const b = after.get(caller);
      if (!b) continue;
      const oldBody = bodyOf(oldLines, a);
      const newBody = bodyOf(newLines, b);
      if (!calls(newBody.join("\n"), helper)) continue;
      const helperLines = new Set(body);
      const left = oldBody.filter((l) => !newBody.includes(l));
      if (!left.length) continue;
      const covered = left.filter((l) => helperLines.has(l)).length;
      if (covered / left.length >= 0.5) return { helper, caller };
    }
  }
  return null;
}
function detectInlined(oldText, newText) {
  if (oldText === newText) return null;
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const before = declaredFunctions(oldLines);
  const after = declaredFunctions(newLines);
  const gone = [...before.keys()].filter((n) => !after.has(n));
  if (!gone.length) return null;
  const newTrimmed = new Set(newLines.map((l) => l.trim()).filter(Boolean));
  for (const helper of gone) {
    const at = before.get(helper);
    const body = bodyOf(oldLines, at);
    if (body.length < 2) continue;
    const core = (l) => l.replace(/^return\s+/, "").replace(/;$/, "");
    const newCores = new Set([...newTrimmed].map(core));
    const survived = body.filter((l) => newTrimmed.has(l) || newCores.has(core(l))).length;
    if (survived / body.length < 0.4) continue;
    for (const caller of after.keys()) {
      const a = before.get(caller);
      const b = after.get(caller);
      if (!a) continue;
      const newBody = bodyOf(newLines, b);
      const oldBody = bodyOf(oldLines, a);
      if (!calls(oldBody.join("\n"), helper)) continue;
      if (calls(newBody.join("\n"), helper)) continue;
      const gained = newBody.filter((l) => !oldBody.includes(l));
      const fromHelper = new Set(body);
      const explained = gained.length > 0 && gained.filter((l) => fromHelper.has(l)).length / gained.length >= 0.5;
      const newText2 = newBody.join("\n");
      const inlineIntoLine = body.some((b3) => {
        const core2 = b3.replace(/^return\s+/, "").replace(/;$/, "");
        return core2.length > 3 && newText2.includes(core2);
      });
      if (explained || inlineIntoLine) return { helper, caller };
    }
  }
  return null;
}

// packages/diff-tool/src/kernel.ts
import { existsSync, readFileSync as readFileSync2 } from "node:fs";
import path2 from "node:path";
var kernel2;
function kernelPath() {
  const here = path2.dirname(new URL(import.meta.url).pathname);
  const candidates = [
    path2.resolve(here, "../engine/diffs-engine.wasm"),
    path2.resolve(here, "../../../plugins/dsh/engine/diffs-engine.wasm"),
    path2.resolve(here, "../../../apps/website/public/engine/rules-core/diffs-engine.wasm")
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}
function loadKernel() {
  if (kernel2 !== void 0) return kernel2;
  const file = kernelPath();
  if (!file) {
    kernel2 = null;
    return null;
  }
  try {
    kernel2 = new WebAssembly.Instance(new WebAssembly.Module(readFileSync2(file)), {}).exports;
  } catch {
    kernel2 = null;
  }
  return kernel2;
}
function call2(req) {
  const ex = loadKernel();
  if (!ex) return null;
  const input = new TextEncoder().encode(JSON.stringify(req));
  const ptr = ex.diffs_alloc(input.length);
  new Uint8Array(ex.memory.buffer, ptr, input.length).set(input);
  const out = ex.diffs_handle(ptr, input.length);
  const len = ex.diffs_box_len(out);
  const text = new TextDecoder().decode(new Uint8Array(ex.memory.buffer, out + 4, len));
  ex.diffs_free(out, len + 4);
  ex.diffs_free(ptr, input.length);
  const parsed = JSON.parse(text);
  return parsed.error ? null : parsed;
}
function sheetDiff(oldBytes, newBytes) {
  const r = call2({
    cmd: "sheet_diff",
    a: Buffer.from(oldBytes).toString("base64"),
    b: Buffer.from(newBytes).toString("base64")
  });
  if (!r?.sheets) return null;
  return {
    kind: "sheet",
    totals: r.totals ?? { added: 0, removed: 0, modified: 0, styleChanged: 0, sheets: r.sheets.length },
    sheets: r.sheets.map((s) => ({
      name: s.name,
      oldName: s.oldName && s.oldName !== s.name ? s.oldName : null,
      added: s.diff?.added ?? 0,
      removed: s.diff?.removed ?? 0,
      modified: s.diff?.modified ?? 0,
      styleChanged: s.diff?.styleChanged ?? 0,
      changes: (s.diff?.changes ?? []).map((c) => ({ ref: c.ref, op: c.op, old: c.old, new: c.new }))
    }))
  };
}
function opcDiff(oldBytes, newBytes, kind) {
  const r = call2({
    cmd: "opc_diff",
    kind,
    a: Buffer.from(oldBytes).toString("base64"),
    b: Buffer.from(newBytes).toString("base64")
  });
  if (!r?.revisions) return null;
  return {
    kind: "opc",
    added: r.added ?? 0,
    removed: r.removed ?? 0,
    summary: r.summary ?? "",
    // The kernel already answered whether two sides were paired and how the words inside them
    // differ; this map used to drop both, which is why the card could never tint a changed word even
    // after the payload learned to carry it. `paired` decided a matched edit; `segments` is the
    // word-level split the side-by-side view needs.
    revisions: r.revisions.map((x2) => ({
      part: x2.part,
      kind: x2.kind,
      old: x2.old ?? "",
      new: x2.new ?? "",
      ...typeof x2.paired === "boolean" ? { paired: x2.paired } : {},
      ...Array.isArray(x2.segments) ? { segments: x2.segments } : {},
      // `move` revisions carry from/to (which slide the content came from / went to). Dropping
      // these made a slide swap look like "no change" in every text surface.
      ...x2.from !== void 0 ? { from: x2.from } : {},
      ...x2.to !== void 0 ? { to: x2.to } : {}
    }))
  };
}

// packages/diff-tool/src/pdf-text.ts
import { readFile } from "node:fs/promises";
import path3 from "node:path";
import { pathToFileURL } from "node:url";
var pdfjs = null;
async function pdfjsDir() {
  const here = import.meta.dirname;
  const candidates = [
    // packages/diff-tool/src → repository root
    path3.resolve(here, "../../../apps/website/public/engine/pdfjs"),
    // apps/cli/lib (the bundled CLI) → repository root
    path3.resolve(here, "../../website/public/engine/pdfjs"),
    // an installed layout: the engine shipped beside the package
    path3.resolve(here, "../engine/pdfjs")
  ];
  const { existsSync: existsSync4 } = await import("node:fs");
  for (const candidate of candidates) {
    if (existsSync4(path3.join(candidate, "pdf.mjs"))) return candidate;
  }
  return null;
}
async function loadPdfjs() {
  if (pdfjs !== null) return pdfjs;
  pdfjs = (async () => {
    const dir = await pdfjsDir();
    if (dir === null) return null;
    const module = await importQuietly(pathToFileURL(path3.join(dir, "pdf.mjs")).href);
    const { existsSync: existsSync4 } = await import("node:fs");
    const worker = existsSync4(path3.join(dir, "pdf.worker.min.mjs")) ? "pdf.worker.min.mjs" : "pdf.worker.mjs";
    module.GlobalWorkerOptions.workerSrc = pathToFileURL(path3.join(dir, worker)).href;
    return module;
  })();
  return pdfjs;
}
async function importQuietly(href) {
  const original = process.stdout.write.bind(process.stdout);
  process.stdout.write = (chunk, ...rest) => {
    const text = typeof chunk === "string" ? chunk : Buffer.isBuffer(chunk) ? chunk.toString("utf8") : String(chunk);
    if (text.startsWith("Warning:")) {
      process.stderr.write(text);
      const callback = rest.find((value) => typeof value === "function");
      callback?.();
      return true;
    }
    return original(chunk, ...rest);
  };
  try {
    return await import(href);
  } finally {
    process.stdout.write = original;
  }
}
async function readPdfText(file) {
  const module = await loadPdfjs();
  if (module === null) throw new Error("pdf.js is not on this machine; run `pnpm sync:engine` to place it");
  const data = new Uint8Array(await readFile(file));
  const doc = await module.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise;
  const lines = [];
  const emptyPages = [];
  for (let pageNumber = 1; pageNumber <= doc.numPages; pageNumber += 1) {
    const page = await doc.getPage(pageNumber);
    const content = await page.getTextContent();
    const byBaseline = /* @__PURE__ */ new Map();
    for (const item of content.items) {
      const str = item.str ?? "";
      if (str.trim() === "") continue;
      const baseline = Math.round((item.transform?.[5] ?? 0) * 2) / 2;
      const bucket = byBaseline.get(baseline) ?? [];
      bucket.push(str);
      byBaseline.set(baseline, bucket);
    }
    if (byBaseline.size === 0) {
      emptyPages.push(pageNumber);
      continue;
    }
    for (const [, parts] of byBaseline) lines.push({ page: pageNumber, text: parts.join(" ").trim() });
  }
  return { pages: doc.numPages, lines, emptyPages };
}
async function diffPdfText(oldFile, newFile) {
  const [before, after] = await Promise.all([readPdfText(oldFile), readPdfText(newFile)]);
  const rows = [];
  let added = 0;
  let removed = 0;
  let modified = 0;
  let moved = 0;
  const pages = Math.max(before.pages, after.pages);
  for (let page = 1; page <= pages; page += 1) {
    const oldLines = before.lines.filter((line) => line.page === page).map((line) => line.text);
    const newLines = after.lines.filter((line) => line.page === page).map((line) => line.text);
    const pairs = alignLines(oldLines, newLines);
    for (const pair of pairs) {
      if (pair.op === "same") continue;
      if (pair.op === "mod") modified += 1;
      else if (pair.op === "add") added += 1;
      else if (pair.op === "move") moved += 1;
      else removed += 1;
      rows.push({ ...pair, page });
    }
  }
  return {
    oldPages: before.pages,
    newPages: after.pages,
    oldEmpty: before.emptyPages,
    newEmpty: after.emptyPages,
    added,
    removed,
    modified,
    moved,
    rows
  };
}
function alignLines(oldLines, newLines) {
  const usedOld = /* @__PURE__ */ new Set();
  const usedNew = /* @__PURE__ */ new Set();
  const rows = [];
  const survivors = [];
  for (let i2 = 0; i2 < oldLines.length; i2 += 1) {
    for (let j = 0; j < newLines.length; j += 1) {
      if (usedNew.has(j)) continue;
      if (oldLines[i2] !== newLines[j]) continue;
      usedOld.add(i2);
      usedNew.add(j);
      survivors.push({ oldIndex: i2, newIndex: j });
      break;
    }
  }
  const crossedBy = /* @__PURE__ */ new Map();
  for (let a = 0; a < survivors.length; a += 1) {
    for (let b = a + 1; b < survivors.length; b += 1) {
      const left = survivors[a];
      const right = survivors[b];
      const orderKept = left.oldIndex < right.oldIndex === left.newIndex < right.newIndex;
      if (orderKept) continue;
      const pushed = Math.abs(left.oldIndex - left.newIndex) >= Math.abs(right.oldIndex - right.newIndex) ? a : b;
      const list = crossedBy.get(pushed) ?? [];
      list.push(pushed === a ? b : a);
      crossedBy.set(pushed, list);
    }
  }
  for (const [index, survivor] of survivors.entries()) {
    const displaced = (crossedBy.get(index) ?? []).length > 0;
    const shiftedOnly = survivor.oldIndex !== survivor.newIndex;
    rows.push({
      op: displaced ? "move" : "same",
      page: 0,
      oldText: oldLines[survivor.oldIndex],
      newText: newLines[survivor.newIndex],
      oldIndex: survivor.oldIndex,
      newIndex: survivor.newIndex,
      ...shiftedOnly && !displaced ? { shifted: true } : {}
    });
  }
  const freeOld = oldLines.map((_, index) => index).filter((index) => !usedOld.has(index));
  const freeNew = newLines.map((_, index) => index).filter((index) => !usedNew.has(index));
  const pairedNew = /* @__PURE__ */ new Set();
  for (const i2 of freeOld) {
    let best = -1;
    let bestScore = 0;
    for (const j of freeNew) {
      if (pairedNew.has(j)) continue;
      const score = similarity2(oldLines[i2], newLines[j]);
      if (score > bestScore) {
        bestScore = score;
        best = j;
      }
    }
    if (best >= 0 && bestScore >= 0.6) {
      usedOld.add(i2);
      pairedNew.add(best);
      rows.push({ op: "mod", page: 0, oldText: oldLines[i2], newText: newLines[best], oldIndex: i2, newIndex: best });
    }
  }
  for (const i2 of freeOld) {
    if (!usedOld.has(i2)) rows.push({ op: "del", page: 0, oldText: oldLines[i2], oldIndex: i2 });
  }
  for (const j of freeNew) {
    if (!pairedNew.has(j)) rows.push({ op: "add", page: 0, newText: newLines[j], newIndex: j });
  }
  return rows.sort((left, right) => {
    const leftKey = left.op === "del" ? left.oldIndex ?? 0 : left.newIndex ?? 0;
    const rightKey = right.op === "del" ? right.oldIndex ?? 0 : right.newIndex ?? 0;
    return leftKey - rightKey;
  });
}
function similarity2(left, right) {
  const a = [...left];
  const b = [...right];
  if (a.length === 0 && b.length === 0) return 1;
  const counts = /* @__PURE__ */ new Map();
  for (const char of a) counts.set(char, (counts.get(char) ?? 0) + 1);
  let shared = 0;
  for (const char of b) {
    const left_count = counts.get(char) ?? 0;
    if (left_count > 0) {
      shared += 1;
      counts.set(char, left_count - 1);
    }
  }
  return 2 * shared / (a.length + b.length);
}

// packages/diff-tool/src/index.ts
var execFileAsync = promisify(execFile);
function isTextFamily(f) {
  return f === "text" || f === "markdown" || f === "code" || f === "csv" || f === "svg";
}
async function resolveRevisionFile(file, revision, cwd) {
  const rel = path4.relative(cwd, path4.resolve(cwd, file));
  try {
    const { stdout } = await execFileAsync("git", ["show", `${revision}:${rel}`], { cwd, maxBuffer: 64 * 1024 * 1024 });
    return stdout;
  } catch (err2) {
    const detail = err2.stderr ?? "";
    if (/does not exist in|exists on disk, but not in/.test(detail)) {
      throw new Error(`${rel} is not in ${revision} \u2014 it may be new, or renamed since then.`);
    }
    if (/unknown revision|bad revision|ambiguous argument|invalid object name/.test(detail)) {
      throw new Error(`there is no revision ${revision} in this repository.`);
    }
    throw new Error(`could not read ${rel} at ${revision}: ${detail.split("\n").find((l) => l.startsWith("fatal:")) ?? detail}`);
  }
}
function partLabel(part, family) {
  if (family === "docx") {
    if (part === "word/document.xml") return "\u6B63\u6587";
    if (/^word\/header\d*\.xml$/.test(part)) return "\u9875\u7709";
    if (/^word\/footer\d*\.xml$/.test(part)) return "\u9875\u811A";
    if (part === "word/footnotes.xml") return "\u811A\u6CE8";
    if (part === "word/comments.xml") return "\u6279\u6CE8";
    return part;
  }
  const slide = /^ppt\/slides\/slide(\d+)\.xml$/.exec(part);
  if (slide !== null) return `\u7B2C ${slide[1]} \u9875`;
  if (part === "ppt/presentation.xml") return "\u6F14\u793A\u6587\u7A3F";
  return part;
}
function groupPdfRows(rows) {
  const byPage = /* @__PURE__ */ new Map();
  for (const row of rows) {
    const bucket = byPage.get(row.page) ?? [];
    bucket.push(row);
    byPage.set(row.page, bucket);
  }
  return [...byPage.entries()].map(([page, pageRows]) => ({
    header: `## page ${page}`,
    lines: pageRows.slice(0, 200).map((row) => ({
      kind: row.op === "add" ? "insert" : row.op === "del" ? "delete" : "update",
      oldLine: null,
      newLine: null,
      text: row.op === "mod" ? `${row.oldText ?? ""} \u2192 ${row.newText ?? ""}` : row.op === "move" ? `${row.oldText ?? ""}\uFF08\u7B2C ${(row.oldIndex ?? 0) + 1} \u884C \u2192 \u7B2C ${(row.newIndex ?? 0) + 1} \u884C\uFF09` : row.op === "add" ? row.newText ?? "" : row.oldText ?? ""
    }))
  }));
}
async function compareFiles(input = {}) {
  const cwd = input.cwd ? path4.resolve(input.cwd) : process.cwd();
  const context = Math.min(Math.max(input.context ?? 3, 0), 20);
  const maxHunks = Math.min(Math.max(input.maxHunks ?? 40, 1), 200);
  let oldPath = input.old;
  let newPath = input.new;
  if (!oldPath && !newPath) throw new Error("diff.compare needs `old` and `new` (or `old` + `revision`).");
  if (oldPath && !newPath && !input.revision) throw new Error("diff.compare needs `new`, or `old` + `revision`.");
  if (!newPath) newPath = oldPath;
  const oldAbs = path4.resolve(cwd, oldPath);
  const newAbs = path4.resolve(cwd, newPath);
  const newFamily = familyOf(path4.basename(newAbs));
  const oldFamily = familyOf(path4.basename(oldAbs));
  const family = newFamily;
  const mixedFamilies = oldFamily !== newFamily && oldFamily !== "unknown" && newFamily !== "unknown" ? { old: oldFamily, new: newFamily } : null;
  const oldLabel = input.revision ? `${oldPath}@${input.revision}` : oldPath;
  const newLabel = newPath;
  if (!isTextFamily(family)) {
    if (family === "pdf") {
      try {
        const pdf = await diffPdfText(oldAbs, newAbs);
        const scans = [...pdf.oldEmpty, ...pdf.newEmpty];
        const summary = `${pdf.oldPages}\u2192${pdf.newPages} page(s) \xB7 +${pdf.added} -${pdf.removed} ~${pdf.modified} >${pdf.moved} line(s)` + (scans.length > 0 ? ` \xB7 ${[...new Set(scans)].length} page(s) have no text layer` : "");
        return {
          schema: "diffs.work/portable@1",
          kind: "binary",
          summary,
          oldLabel,
          newLabel,
          family,
          added: pdf.added,
          removed: pdf.removed,
          hunks: groupPdfRows(pdf.rows),
          truncated: pdf.rows.length > 200,
          note: scans.length > 0 ? `Pages without a text layer cannot be compared (a scan has no text to read): ${[...new Set(scans)].join(", ")}.` : summary
        };
      } catch (error) {
        if (process.env.DIFFS_PDF_DEBUG === "1") {
          process.stderr.write(`diffs: pdf comparison unavailable: ${error instanceof Error ? error.message : String(error)}
`);
        }
      }
    }
    if (family === "xlsx" || family === "docx" || family === "pptx") {
      try {
        const oldBytes = new Uint8Array(await readFile2(oldAbs));
        const newBytes = new Uint8Array(await readFile2(newAbs));
        if (family === "xlsx") {
          let sheet = sheetDiff(oldBytes, newBytes);
          const kernelSawNothing = !sheet || sheet.totals.added + sheet.totals.removed + sheet.totals.modified + sheet.totals.styleChanged === 0;
          if (kernelSawNothing) {
            try {
              const ts = compareXlsx(oldBytes, newBytes);
              const sheets = ts.diff.sheets;
              const total = sheets.reduce(
                (acc, sh) => ({
                  added: acc.added + sh.added,
                  removed: acc.removed + sh.removed,
                  modified: acc.modified + sh.modified,
                  styleChanged: acc.styleChanged + (sh.styleChanged ?? 0),
                  sheets: acc.sheets + (sh.status === "changed" || sh.status === "added" || sh.status === "removed" ? 1 : 0)
                }),
                { added: 0, removed: 0, modified: 0, styleChanged: 0, sheets: 0 }
              );
              if (total.added + total.removed + total.modified + total.styleChanged > 0) {
                const summary = `${total.sheets} sheet(s), ${total.added} added / ${total.removed} removed / ${total.modified} changed cells`;
                return {
                  schema: "diffs.work/portable@1",
                  kind: "binary",
                  summary,
                  oldLabel,
                  newLabel,
                  family,
                  added: total.added,
                  removed: total.removed,
                  hunks: sheets.filter((sh) => sh.changes.length > 0).map((sh) => ({
                    header: `## ${sh.name}`,
                    lines: sh.changes.slice(0, 200).map((c) => ({
                      kind: c.op === "add" ? "add" : c.op === "del" ? "del" : "update",
                      oldLine: null,
                      newLine: null,
                      text: `${c.ref}${c.op === "add" ? " + " + (c.new?.text ?? "") : c.op === "del" ? " - " + (c.old?.text ?? "") : " " + (c.old?.text ?? "") + " \u2192 " + (c.new?.text ?? "")}`,
                      ref: c.ref,
                      op: c.op,
                      cellOld: c.old?.text,
                      cellNew: c.new?.text
                    }))
                  })),
                  truncated: false,
                  note: summary
                };
              }
            } catch {
            }
          }
          if (sheet) {
            const t = sheet.totals;
            const lines = sheet.sheets.filter((s) => s.added + s.removed + s.modified + s.styleChanged > 0).map(
              (s) => `${s.name}: +${s.added} -${s.removed} ~${s.modified}` + (s.styleChanged ? ` \u270E${s.styleChanged}` : "") + (s.oldName ? ` (was ${s.oldName})` : "")
            );
            return {
              schema: "diffs.work/portable@1",
              kind: "binary",
              summary: `${t.sheets} sheet(s), ${t.added} added / ${t.removed} removed / ${t.modified} changed cells`,
              oldLabel,
              newLabel,
              family,
              added: t.added,
              removed: t.removed,
              hunks: sheet.sheets.filter((s) => s.changes.length > 0).map((s) => ({
                header: `## ${s.name}`,
                lines: s.changes.slice(0, 200).map((c) => ({
                  kind: c.op === "add" ? "add" : c.op === "del" ? "del" : "update",
                  oldLine: null,
                  newLine: null,
                  text: `${c.ref}${c.op === "add" ? " + " + (c.new ?? "") : c.op === "remove" ? " - " + (c.old ?? "") : " " + (c.old ?? "") + " \u2192 " + (c.new ?? "")}`,
                  // Structured cell fields so a renderer can pair remove/add by ref and show a
                  // single "A6: A-005 → A-006" row with word-level highlighting, instead of two
                  // orphan lines that look unrelated. The `text` above stays for older readers.
                  ref: c.ref,
                  op: c.op,
                  cellOld: c.old,
                  cellNew: c.new
                }))
              })),
              truncated: false,
              // see the docx branch: an own `undefined` property is not lossless JSON
              note: `${t.sheets} sheet(s), ${t.added} added / ${t.removed} removed / ${t.modified} changed cells`
            };
          }
        } else {
          const opc = opcDiff(oldBytes, newBytes, family) ?? tsOoxml(oldBytes, newBytes, family);
          if (opc) {
            const parts = [...new Set(opc.revisions.map((r) => r.part))];
            return {
              schema: "diffs.work/portable@1",
              kind: "binary",
              summary: opc.summary,
              oldLabel,
              newLabel,
              family,
              added: opc.added,
              removed: opc.removed,
              hunks: parts.map((part) => ({
                // A Word comparison is read by a person, and `word/document.xml` names a file
                // inside the zip, not anything they wrote. The part is still identified when it is
                // not the body (a header, a footer, a slide), but in the reader's words.
                header: `## ${partLabel(part, family)}`,
                lines: opc.revisions.filter((r) => r.part === part).slice(0, 200).map((r) => {
                  const rev2 = r;
                  const isMove = rev2.kind === "move" && rev2.from !== void 0 && rev2.to !== void 0;
                  return {
                    kind: isMove ? "move" : r.old === void 0 ? "insert" : r.new === void 0 ? "delete" : "update",
                    oldLine: null,
                    newLine: null,
                    text: isMove ? r.new || r.old || "" : r.old !== void 0 && r.new !== void 0 ? `${r.old} \u2192 ${r.new}` : r.new ?? r.old ?? "",
                    ...isMove ? { from: rev2.from, to: rev2.to, operation: "move" } : {},
                    paired: rev2.paired === true,
                    segments: rev2.segments ?? null
                  };
                })
              })),
              truncated: false,
              // No `unified` key at all: assigning `undefined` leaves an own property whose
              // value cannot survive JSON, and a host that requires lossless JSON rejects the
              // whole result — which is why every docx tool call came back as "value is not
              // lossless JSON" while code results were fine.
              note: opc.summary
            };
          }
        }
      } catch {
      }
    }
    return {
      schema: "diffs.work/portable@1",
      kind: "binary",
      // One message cannot serve both cases. `doc`/`xls`/`ppt` are OLE2 binaries from before 2007:
      // nothing in this project reads them, in the browser or out of it, and saying "the browser
      // engine does it" sent the reader to a page that cannot help. Everything else here really is
      // waiting on the viewer's kernel.
      summary: family === "legacy-office" ? `NOT COMPARED: ${family} files are the pre-2007 OLE2 formats. Neither the CLI nor the viewer reads them, so this pair cannot be compared anywhere in this project. Save as .docx / .xlsx / .pptx and compare those.` : `NOT COMPARED: ${family} files are diffed by the browser engine, which the CLI does not run. The zero counts here are not a result.`,
      oldLabel,
      newLabel,
      family,
      added: 0,
      removed: 0,
      hunks: [],
      truncated: false,
      // The counts above are zeros because nothing was compared here, not because the two files
      // are the same. Saying so plainly matters: "0 added, 0 removed" that means "not compared"
      // is the most dangerous answer this tool can give.
      note: `NOT COMPARED: ${family} files are diffed by the browser engine, which the CLI does not run. The zero counts here are not a result. To actually compare them, run \`diffs local\` and open the compare page.`
    };
  }
  const LIMIT_BYTES = 32 * 1024 * 1024;
  const LIMIT_LINES = 25e3;
  const tooBig = async (label, file, text) => {
    const size = text ? text.length : (await stat(file)).size;
    if (size > LIMIT_BYTES) {
      throw new Error(
        `${label} is ${(size / 1024 / 1024).toFixed(1)} MB, over the ${LIMIT_BYTES / 1024 / 1024} MB limit. Split it, or compare the two revisions that matter with --revision.`
      );
    }
    return text;
  };
  let oldText;
  let newText;
  if (input.revision) {
    oldText = await resolveRevisionFile(oldPath, input.revision, cwd);
    await tooBig(`${oldPath}@${input.revision}`, oldAbs, oldText);
    newText = await readFile2(newAbs, "utf8");
    await tooBig(newPath, newAbs, newText);
  } else {
    await stat(oldAbs);
    await tooBig(oldPath, oldAbs);
    await tooBig(newPath, newAbs);
    oldText = await readFile2(oldAbs, "utf8");
    newText = await readFile2(newAbs, "utf8");
  }
  for (const [label, text] of [[oldPath, oldText], [newPath, newText]]) {
    const lines = text.split("\n").length;
    if (lines > LIMIT_LINES) {
      throw new Error(
        `${label} has ${lines} lines, over the ${LIMIT_LINES} line limit. Comparison is meant for files a person can read; split this one.`
      );
    }
  }
  const result = family === "code" ? diffCode(oldText, newText, path4.basename(newAbs), context) : diffText(oldText, newText, context);
  const all = result.hunks;
  const hunks = all.slice(0, maxHunks).map((h) => ({
    header: h.header,
    lines: h.lines.map((l) => ({ kind: l.kind, oldLine: l.oldLine, newLine: l.newLine, text: l.text }))
  }));
  const out = {
    schema: "diffs.work/portable@1",
    kind: family === "code" ? "code" : "text",
    // Set here so the object is complete at construction; the semantic pass may replace it.
    summary: "",
    oldLabel,
    newLabel,
    family,
    added: result.added,
    removed: result.removed,
    hunks,
    truncated: all.length > hunks.length
  };
  if (family === "code") out.symbols = result.symbols;
  if (!out.summary) out.summary = summarizeThin(out);
  if (mixedFamilies) {
    out.note = `${oldLabel} is ${mixedFamilies.old} and ${newLabel} is ${mixedFamilies.new}; the comparison used the ${mixedFamilies.new} rules for both.`;
  }
  const sem = semanticDiff(oldText, newText, path4.basename(newAbs), context);
  if (sem) {
    {
      const live = () => (sem.hunks ?? []).filter((h) => h.lines.length > 0);
      const textOf = (l) => (l.text ?? "").trim();
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "insert" && h.operation !== "delete") continue;
        h.lines = h.lines.filter((l) => !(l.oldNo != null && l.newNo != null));
      }
      sem.hunks = live();
      const movedText = /* @__PURE__ */ new Map();
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "move") continue;
        for (const l of h.lines) {
          const t = textOf(l);
          if (t) movedText.set(t, (movedText.get(t) ?? 0) + 1);
        }
      }
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "delete") continue;
        h.lines = h.lines.filter((l) => {
          const t = textOf(l);
          const n = t ? movedText.get(t) ?? 0 : 0;
          if (n === 0) return true;
          movedText.set(t, n - 1);
          return false;
        });
      }
      sem.hunks = live();
      const pool = /* @__PURE__ */ new Map();
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "delete") continue;
        for (const l of h.lines) {
          const t = textOf(l);
          if (t) pool.set(t, (pool.get(t) ?? 0) + 1);
        }
      }
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "insert") continue;
        h.lines = h.lines.filter((l) => {
          const t = textOf(l);
          const n = t ? pool.get(t) ?? 0 : 0;
          if (n === 0) return true;
          pool.set(t, n - 1);
          return false;
        });
      }
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "delete") continue;
        h.lines = h.lines.filter((l) => {
          const t = textOf(l);
          const n = t ? pool.get(t) ?? 0 : 0;
          if (n === 0) return false;
          pool.set(t, n - 1);
          return true;
        });
      }
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "insert" && h.operation !== "delete") continue;
        h.lines = h.lines.filter((l) => /[\p{L}\p{N}]/u.test(l.text ?? ""));
      }
      sem.hunks = live();
    }
    const extracted = detectExtracted(oldText, newText);
    const inlined = extracted ? null : detectInlined(oldText, newText);
    if (inlined) out.inlined = inlined;
    if (extracted) out.extracted = extracted;
    const renamed = detectRename(oldText, newText);
    if (renamed) {
      for (const h of sem.hunks ?? []) h.operation = "renamed";
      out.rename = renamed;
    }
    const moveHunks = (sem.hunks ?? []).filter((h) => h.operation === "move");
    const editHunks = (sem.hunks ?? []).filter((h) => h.operation === "update");
    const oldAll = oldText.split("\n"), newAll = newText.split("\n");
    const movedTextChanged = moveHunks.some((h) => h.lines.some((l) => {
      if (l.oldNo == null || l.newNo == null) return false;
      const o = oldAll[l.oldNo] ?? oldAll[l.oldNo - 1];
      const n = newAll[l.newNo] ?? newAll[l.newNo - 1];
      return o != null && n != null && o.trim() !== n.trim();
    }));
    const movedAndEdited = movedTextChanged;
    if (movedAndEdited) out.movedWithEdit = true;
    if (!renamed && !/\.py$/i.test(newAbs)) {
      const oldLines = oldText.split("\n");
      const newLines = newText.split("\n");
      for (const h of sem.hunks ?? []) {
        if (h.operation !== "update") continue;
        const olds = h.lines.map((l) => l.oldNo).filter((n) => n != null);
        const news = h.lines.map((l) => l.newNo).filter((n) => n != null);
        if (!olds.length || !news.length) continue;
        const o0 = Math.min(...olds);
        const o1 = Math.max(...olds);
        const n0 = Math.min(...news);
        const n1 = Math.max(...news);
        if (isReformatOnly(oldLines, newLines, [o0, o1], [n0, n1])) h.operation = "reformatted";
      }
    }
    out.semantic = sem;
    out.summary = extracted ? `\u62BD\u53D6\u51FD\u6570\uFF1A\u4ECE ${extracted.caller} \u4E2D\u62C6\u51FA ${extracted.helper}` : renamed ? `\u91CD\u547D\u540D\uFF1A${renamed.from} \u2192 ${renamed.to}` : sem.summary;
  }
  out.counts = {
    added: out.added,
    removed: out.removed,
    changed: sem?.updates ?? 0,
    ratio: ratioOf(out.added + out.removed, oldText, newText)
  };
  const ast = astDiff(oldText, newText, path4.basename(newAbs));
  if (ast) out.ast = ast;
  if (family === "code") {
    const types = symbolTypes([
      { path: path4.basename(oldAbs), text: oldText },
      { path: path4.basename(newAbs), text: newText }
    ]);
    if (types) out.types = types;
  }
  if (input.format === "unified") out.unified = renderUnified(hunks, oldLabel, newLabel);
  return out;
}
function renderUnified(hunks, oldLabel, newLabel) {
  const lines = [`--- ${oldLabel}`, `+++ ${newLabel}`];
  for (const h of hunks) {
    lines.push(h.header);
    for (const l of h.lines) lines.push((l.kind === "insert" ? "+" : l.kind === "delete" ? "-" : " ") + l.text);
  }
  return lines.join("\n");
}
function ratioOf(changed, before, after) {
  const lines = Math.max(1, before.split("\n").length, after.split("\n").length);
  return Math.round(Math.min(1, changed / lines) * 1e6) / 1e6;
}
function tsOoxml(oldBytes, newBytes, family) {
  if (family !== "docx" && family !== "pptx") return null;
  try {
    const r = family === "docx" ? diffDocx(oldBytes, newBytes) : diffPptx(oldBytes, newBytes);
    if (!r.revisions.length) return null;
    return {
      summary: r.summary,
      added: r.added,
      removed: r.removed,
      // `paired` and `segments` used to be dropped here, so the card could never tell a matched
      // edit from an unrelated delete-plus-insert even though the kernel had said which it was.
      revisions: r.revisions.map((v) => ({
        part: v.part,
        old: v.old,
        new: v.new,
        paired: v.paired,
        segments: v.segments
      }))
    };
  } catch (e) {
    if (process.env.DIFFS_DEBUG_OOXML) console.error("[tsOoxml] failed:", e);
    return null;
  }
}
function summarizeThin(r) {
  if (r.kind === "binary") {
    if (r.note && !r.note.startsWith("NOT COMPARED")) return r.note;
    if (r.family === "legacy-office") {
      return `${r.newLabel}\uFF08legacy-office\uFF09\u662F 2007 \u5E74\u524D\u7684\u4E8C\u8FDB\u5236\u683C\u5F0F\uFF0C\u672C\u9879\u76EE\u8BFB\u4E0D\u4E86\uFF1B\u53E6\u5B58\u4E3A .docx / .xlsx / .pptx \u518D\u6BD4\u3002`;
    }
    return `${r.newLabel}\uFF08${r.family}\uFF09\u9700\u8981 WASM \u6E32\u67D3\u5668\uFF0C\u8BF7\u5728 diffs.work \u672C\u5730\u89C6\u56FE\u6253\u5F00\u3002`;
  }
  if (!r.hunks.length) return `${r.oldLabel} \u4E0E ${r.newLabel} \u5B8C\u5168\u4E00\u81F4\uFF08${r.added + r.removed === 0 ? "\u65E0\u5DEE\u5F02" : ""}\uFF09\u3002`;
  const sym = r.symbols ? ` \xB7 symbols +${r.symbols.added.length}/-${r.symbols.removed.length}` : "";
  return `${r.hunks.length} \u5904\u5DEE\u5F02 \xB7 +${r.added}/-${r.removed} \u884C${sym}`;
}

// plugins/core/src/index.ts
import { spawn } from "node:child_process";
import { copyFileSync, existsSync as existsSync2, mkdirSync, readFileSync as readFileSync3, rmSync } from "node:fs";
import path5 from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath as fileURLToPath2 } from "node:url";

// packages/diff-ui/src/lib/pierre-model.ts
function alignSplitRows(hunks) {
  const flatten = [];
  hunks.forEach((h, hunkIndex) => {
    for (const l of h.lines) flatten.push({ l, op: h.operation, hunkIndex });
  });
  const newNoOf = new Array(flatten.length).fill(0);
  {
    let carry = 0;
    for (let i2 = flatten.length - 1; i2 >= 0; i2 -= 1) {
      const n = flatten[i2].l.newNo;
      if (n != null && n > 0) carry = n;
      newNoOf[i2] = carry;
    }
  }
  const rankOf = (i2) => {
    const l = flatten[i2].l;
    if (l.newNo != null) return [l.newNo, 1];
    const next = newNoOf[i2];
    if (next > 0) return [next, 0];
    return [Number.MAX_SAFE_INTEGER, l.oldNo ?? i2];
  };
  const order = flatten.map((_, i2) => i2);
  order.sort((a, b) => {
    const [ra, ia] = rankOf(a);
    const [rb, ib] = rankOf(b);
    return ra - rb || ia - ib || flatten[a].hunkIndex - flatten[b].hunkIndex;
  });
  const sorted = order.map((i2) => flatten[i2]);
  flatten.length = 0;
  flatten.push(...sorted);
  const movedFromIds = /* @__PURE__ */ new Map();
  const connectors = [];
  const moveIds = /* @__PURE__ */ new Map();
  for (const { op, hunkIndex, l } of flatten) {
    if (op !== "move" || l.kind !== "move") continue;
    if (!moveIds.has(hunkIndex)) {
      const id = `mv-${hunkIndex}`;
      moveIds.set(hunkIndex, id);
      connectors.push({ id, kind: "moved", tone: "move" });
    }
  }
  const rows = [];
  const positionKey = (row) => row.left && row.right ? `p${row.left.line}:${row.right.line}` : null;
  const claimed = /* @__PURE__ */ new Set();
  const movePositions = /* @__PURE__ */ new Set();
  const pushRow = (row) => {
    const pk = positionKey(row);
    if (pk && claimed.has(pk)) {
      if (row.type === "edit" && movePositions.has(pk)) {
        rows.push(row);
        return;
      }
      return;
    }
    if (pk) {
      claimed.add(pk);
      if (row.type === "move") movePositions.add(pk);
    }
    rows.push(row);
  };
  const run = { dels: [], adds: [] };
  const updDelQueue = [];
  const tokenSimilarity = (a, b) => {
    const ta = a.match(/\S+/g) ?? [];
    const tb = b.match(/\S+/g) ?? [];
    if (!ta.length && !tb.length) return 1;
    if (!ta.length || !tb.length) return 0;
    const setB = new Set(tb);
    const shared = ta.filter((t) => setB.has(t)).length;
    return shared / Math.max(ta.length, tb.length);
  };
  const flush = () => {
    if (!run.dels.length && !run.adds.length) return;
    const paired = [];
    const usedAdds = /* @__PURE__ */ new Set();
    for (const left of run.dels) {
      let bestIdx = -1;
      let bestSim = 0;
      for (let j = 0; j < run.adds.length; j++) {
        if (usedAdds.has(j)) continue;
        const sim = tokenSimilarity(left.text, run.adds[j].text);
        if (sim > bestSim) {
          bestSim = sim;
          bestIdx = j;
        }
      }
      if (bestIdx >= 0 && bestSim >= 0.3) {
        paired.push({ left, right: run.adds[bestIdx] });
        usedAdds.add(bestIdx);
      } else {
        paired.push({ left });
      }
    }
    for (let j = 0; j < run.adds.length; j++) {
      if (!usedAdds.has(j)) paired.push({ right: run.adds[j] });
    }
    for (const { left, right } of paired) {
      pushRow({
        key: `${left?.line ?? "-"}:${right?.line ?? "-"}:${left ? "d" : ""}${right ? "a" : ""}`,
        type: left && right ? "edit" : left ? "del" : "add",
        left,
        right,
        connector: run.connector
      });
    }
    run.dels = [];
    run.adds = [];
  };
  let lastNew = 0;
  let runHunk = -1;
  for (const { l, op, hunkIndex } of flatten) {
    if (hunkIndex !== runHunk) {
      flush();
      runHunk = hunkIndex;
    }
    if (l.kind === "upd-del") {
      updDelQueue.push({ line: l.oldNo ?? 0, text: l.text, side: "old" });
      continue;
    }
    if (l.kind === "upd-ins") {
      const left = updDelQueue.pop();
      const right = l.newNo == null ? void 0 : { line: l.newNo, text: l.text, side: "new" };
      if (updDelQueue.length) {
        for (const d of updDelQueue.splice(0)) run.dels.push(d);
      }
      flush();
      const id = `ed-${hunkIndex}-${l.newNo ?? left?.line ?? 0}`;
      if (!connectors.some((c) => c.id === id)) connectors.push({ id, kind: "modified", tone: "edit" });
      pushRow({
        key: `e${left?.line ?? "-"}:${l.newNo ?? "-"}`,
        type: "edit",
        left,
        right,
        connector: { id, end: "from" }
      });
      if (l.newNo != null) lastNew = Math.max(lastNew, l.newNo);
      continue;
    }
    if (l.kind === "move") {
      const id = op === "move" ? moveIds.get(hunkIndex) ?? `mv-${hunkIndex}` : void 0;
      if (id && !connectors.some((c) => c.id === id)) connectors.push({ id, kind: "moved", tone: "move" });
      pushRow({
        key: `m${l.oldNo ?? "-"}:${l.newNo ?? "-"}`,
        type: "move",
        left: l.oldNo == null ? void 0 : { line: l.oldNo, text: l.text, side: "old" },
        right: l.newNo == null ? void 0 : { line: l.newNo, text: l.text, side: "new" },
        connector: id ? { id, end: "from" } : void 0
      });
      if (l.newNo != null) lastNew = Math.max(lastNew, l.newNo);
      continue;
    }
    if (l.kind === "del") {
      run.dels.push({ line: l.oldNo ?? 0, text: l.text, side: "old" });
      continue;
    }
    if (l.kind === "ins") {
      run.adds.push({ line: l.newNo ?? 0, text: l.text, side: "new" });
      continue;
    }
    flush();
    pushRow({
      key: `c${l.oldNo ?? "-"}:${l.newNo ?? "-"}`,
      type: "context",
      left: l.oldNo == null ? void 0 : { line: l.oldNo, text: l.text, side: "old" },
      right: l.newNo == null ? void 0 : { line: l.newNo, text: l.text, side: "new" }
    });
    if (l.newNo != null) lastNew = Math.max(lastNew, l.newNo);
  }
  for (const d of updDelQueue.splice(0)) run.dels.push(d);
  flush();
  const merged = [];
  const usedKeys = /* @__PURE__ */ new Set();
  for (const row of rows) {
    if (usedKeys.has(row.key)) continue;
    if (row.type === "move") {
      const editRow = rows.find(
        (r) => r.type === "edit" && !usedKeys.has(r.key) && r.left?.line === row.left?.line && r.right?.line === row.right?.line
      );
      if (editRow) {
        merged.push({
          ...row,
          key: editRow.key,
          type: "move-edit",
          connector: row.connector,
          left: editRow.left ?? row.left
        });
        usedKeys.add(row.key);
        usedKeys.add(editRow.key);
        continue;
      }
    }
    merged.push(row);
    usedKeys.add(row.key);
  }
  const textToAdd = /* @__PURE__ */ new Map();
  for (let i2 = 0; i2 < merged.length; i2++) {
    const r = merged[i2];
    if (r.type === "add" && r.right) {
      const t = r.right.text.trim();
      if (t && t.length > 2 && !textToAdd.has(t)) textToAdd.set(t, i2);
    }
  }
  const finalRows = [];
  const consumedAdd = /* @__PURE__ */ new Set();
  for (let i2 = 0; i2 < merged.length; i2++) {
    const r = merged[i2];
    if (r.type === "del" && r.left) {
      const t = r.left.text.trim();
      const addIdx = textToAdd.get(t);
      if (addIdx != null && !consumedAdd.has(addIdx)) {
        const addRow = merged[addIdx];
        const moveId = `pm-${r.left.line}-${addRow.right.line}`;
        finalRows.push({
          key: `pm${r.left.line}:${addRow.right.line}`,
          type: "move",
          left: r.left,
          right: addRow.right,
          connector: { id: moveId, end: "from" }
        });
        connectors.push({ id: moveId, kind: "moved", tone: "move" });
        consumedAdd.add(addIdx);
        continue;
      }
    }
    if (consumedAdd.has(i2)) continue;
    finalRows.push(r);
  }
  const reused = /* @__PURE__ */ new Set();
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const del = finalRows[i2];
    if (del.type !== "del" || !del.left) continue;
    const oldTokens = del.left.text.trim().match(/\S+/g) ?? [];
    if (!oldTokens.length) continue;
    const head = oldTokens[0];
    let best = -1, bestSim = 0;
    for (let j = 0; j < finalRows.length; j++) {
      if (reused.has(j)) continue;
      const add = finalRows[j];
      if (add.type !== "add" || !add.right) continue;
      const newTokens = add.right.text.trim().match(/\S+/g) ?? [];
      if (newTokens[0] !== head) continue;
      const sim = tokenSimilarity(del.left.text, add.right.text);
      if (sim > bestSim) {
        bestSim = sim;
        best = j;
      }
    }
    if (best >= 0 && bestSim >= 0.5) {
      const add = finalRows[best];
      finalRows[i2] = { ...del, type: "edit", right: add.right, connector: add.connector };
      reused.add(best);
    }
  }
  for (let k = finalRows.length - 1; k >= 0; k--) if (reused.has(k)) finalRows.splice(k, 1);
  const addTexts = /* @__PURE__ */ new Map();
  for (const r of finalRows) {
    if ((r.type === "add" || r.type === "inlined" || r.type === "extracted") && r.right) {
      const t = r.right.text.trim();
      if (t && t.length > 2) {
        if (!addTexts.has(t)) addTexts.set(t, []);
        addTexts.get(t).push(r.right.line);
      }
    }
  }
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const r = finalRows[i2];
    if (r.type !== "move" || !r.left || !r.right) continue;
    const t = r.left.text.trim();
    if (t.length <= 2 || r.right?.line == null) continue;
    const addPositions = addTexts.get(t);
    if (addPositions && addPositions.some((pos) => pos !== r.right.line)) {
      finalRows[i2] = { ...r, type: "inlined" };
    }
  }
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const r = finalRows[i2];
    if (r.type !== "edit" && r.type !== "move-edit" || !r.left || !r.right) continue;
    const oldTokens = r.left.text.match(/\S+/g) ?? [];
    const newTokens = r.right.text.match(/\S+/g) ?? [];
    if (oldTokens.length !== newTokens.length) continue;
    const diffs = [];
    for (let j = 0; j < oldTokens.length; j++) {
      if (oldTokens[j] !== newTokens[j]) diffs.push(j);
    }
    if (diffs.length !== 1 || diffs[0] === 0) continue;
    const oldTok = oldTokens[diffs[0]];
    const newTok = newTokens[diffs[0]];
    const simpleName = (t) => /^[A-Za-z_$][\w$]*[=]?$/.test(t) || /^[A-Za-z_$][\w$]*\(\)$/.test(t);
    if (simpleName(oldTok) && simpleName(newTok) && oldTok !== newTok) {
      finalRows[i2] = { ...r, type: "renamed" };
    }
  }
  const leftByLine = /* @__PURE__ */ new Map();
  for (const r of finalRows) if (r.left && r.left.line != null) leftByLine.set(r.left.line, r);
  const bodyFingerprints = [];
  for (const r of finalRows) {
    if (r.type !== "del" || !r.left?.text.match(/(?:export\s+)?function\s+\w+/)) continue;
    const startLine = r.left.line;
    if (startLine == null) continue;
    const body = [];
    for (let n = startLine + 1; n <= startLine + 40; n += 1) {
      const line = leftByLine.get(n);
      if (!line) continue;
      const text = line.left?.text.trim() ?? "";
      if (text === "}") break;
      if (text.length > 2) body.push(text);
    }
    if (body.length) bodyFingerprints.push(body);
  }
  const overlap = (a, b) => {
    const ta = a.match(/\S+/g) ?? [];
    const tb = b.match(/\S+/g) ?? [];
    if (!ta.length || !tb.length) return 0;
    const setB = new Set(tb);
    return ta.filter((t) => setB.has(t)).length / Math.max(ta.length, tb.length);
  };
  const addedFuncLines = /* @__PURE__ */ new Set();
  for (const r of finalRows) {
    if (r.type !== "add" || !r.right) continue;
    if (/(?:export\s+)?function\s+\w+/.test(r.right.text)) addedFuncLines.add(r.right.line);
  }
  const underNewFunction = (line) => {
    for (const h of addedFuncLines) if (line > h && line - h <= 12) return true;
    return false;
  };
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const r = finalRows[i2];
    if (!r.right || r.type !== "add" && r.type !== "edit" && r.type !== "move") continue;
    const target = r.right.text.trim();
    if (target.length <= 2 || underNewFunction(r.right.line)) continue;
    for (const body of bodyFingerprints) {
      if (body.some((line) => overlap(line, target) >= 0.7)) {
        finalRows[i2] = { ...r, type: "inlined" };
        break;
      }
    }
  }
  const seenRight = /* @__PURE__ */ new Map();
  for (let i2 = finalRows.length - 1; i2 >= 0; i2--) {
    const r = finalRows[i2];
    if (r.right?.line == null) continue;
    const existing = seenRight.get(r.right.line);
    if (existing != null) {
      const priority = (t) => t === "inlined" || t === "extracted" ? 3 : t === "renamed" ? 2 : t === "move-edit" || t === "edit" ? 1 : 0;
      if (priority(r.type) >= priority(finalRows[existing].type)) {
        if (!r.left && finalRows[existing].left) finalRows[i2] = { ...r, left: finalRows[existing].left };
        finalRows.splice(existing, 1);
        for (const [line, idx] of seenRight) if (idx > existing) seenRight.set(line, idx - 1);
        seenRight.set(r.right.line, i2 > existing ? i2 - 1 : i2);
      } else {
        finalRows.splice(i2, 1);
        for (const [line, idx] of seenRight) if (idx > i2) seenRight.set(line, idx - 1);
      }
    } else {
      seenRight.set(r.right.line, i2);
    }
  }
  finalRows.sort((a, b) => {
    const aPos = a.right?.line ?? a.left?.line ?? Infinity;
    const bPos = b.right?.line ?? b.left?.line ?? Infinity;
    return aPos - bPos;
  });
  const funcRanges = [];
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const r = finalRows[i2];
    if (!r.left) continue;
    const m = r.left.text.match(/(?:export\s+)?function\s+(\w+)/);
    if (!m || r.left.line == null) continue;
    if (funcRanges.some((fr) => fr.oldStart === r.left.line)) continue;
    let depth = 0;
    let endLine = r.left.line;
    let foundClose = false;
    for (let j = i2; j < finalRows.length && !foundClose; j++) {
      const br = finalRows[j];
      if (!br.left) continue;
      for (const ch of br.left.text) {
        if (ch === "{") depth++;
        else if (ch === "}") {
          depth--;
          if (depth <= 0 && j > i2) {
            foundClose = true;
          }
        }
      }
      if (br.left.line != null) endLine = br.left.line;
    }
    funcRanges.push({ name: m[1], oldStart: r.left.line, oldEnd: endLine, rowIndex: i2 });
  }
  const consumedSources = /* @__PURE__ */ new Set();
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const r = finalRows[i2];
    if ((r.type === "add" || r.type === "inlined") && r.right) {
      const m = r.right.text.match(/(?:export\s+)?function\s+(\w+)/);
      if (!m) continue;
      const bodyIndices = [];
      let braceDepth = 0;
      let foundOpen = false;
      for (let j = i2; j < finalRows.length; j++) {
        const br = finalRows[j];
        if (!br.right) {
          if (foundOpen && braceDepth <= 0) break;
          continue;
        }
        const txt = br.right.text;
        let closesFunction = false;
        for (const ch of txt) {
          if (ch === "{") {
            braceDepth++;
            foundOpen = true;
          } else if (ch === "}") {
            braceDepth--;
            if (braceDepth === 0 && foundOpen) closesFunction = true;
          }
        }
        if (j > i2 && !closesFunction) bodyIndices.push(j);
        if (foundOpen && braceDepth <= 0 && j > i2) break;
      }
      if (bodyIndices.length === 0) continue;
      const delTexts = new Set(finalRows.filter((dr) => dr.type === "del" && dr.left).map((dr) => dr.left.text.trim()));
      const movedFromOtherTexts = /* @__PURE__ */ new Set();
      for (const mr of finalRows) {
        if ((mr.type === "move" || mr.type === "move-edit") && mr.left?.line != null && mr.left.text.trim().length > 2) {
          const srcFunc = funcRanges.find((fr) => mr.left.line >= fr.oldStart && mr.left.line <= fr.oldEnd);
          if (srcFunc && srcFunc.name !== m[1]) movedFromOtherTexts.add(mr.left.text.trim());
        }
      }
      const bodyTexts = bodyIndices.map((j) => (finalRows[j].right?.text ?? "").trim());
      const textMatchCount = bodyTexts.filter((bt) => bt && bt.length > 2 && (delTexts.has(bt) || movedFromOtherTexts.has(bt))).length;
      const moveFromOtherFunc = bodyIndices.filter((j) => {
        const br = finalRows[j];
        if (br.type !== "move" && br.type !== "move-edit" && br.type !== "inlined" || br.left?.line == null) return false;
        const oldLine = br.left.line;
        const sourceFunc = funcRanges.find((fr) => oldLine >= fr.oldStart && oldLine <= fr.oldEnd);
        if (!sourceFunc) return false;
        return sourceFunc.name !== m[1];
      }).length;
      const totalEvidence = textMatchCount + moveFromOtherFunc;
      if (totalEvidence >= Math.max(1, bodyIndices.length * 0.3)) {
        const groupId = `ex-${m[1]}-${r.right.line}`;
        connectors.push({ id: groupId, kind: "modified", tone: "edit" });
        finalRows[i2] = { ...r, type: "extracted", connector: { id: groupId, end: "from" } };
        let sourceFunc;
        let sourceHits = 0;
        for (const fr of funcRanges) {
          if (fr.name === m[1]) continue;
          const hits = bodyIndices.filter((j) => {
            const br = finalRows[j];
            return br.right && finalRows.some((dr) => dr.left?.line != null && dr.left.line >= fr.oldStart && dr.left.line <= fr.oldEnd && tokenSimilarity(dr.left.text, br.right.text) >= 0.5);
          }).length;
          if (hits > sourceHits) {
            sourceHits = hits;
            sourceFunc = fr;
          }
        }
        const consumed = /* @__PURE__ */ new Set();
        const bodySet = new Set(bodyIndices);
        for (const j of bodyIndices) {
          const br = finalRows[j];
          if (!br.right || !br.right.text.trim()) continue;
          let best = -1, bestSim = 0;
          for (let k = 0; k < finalRows.length; k++) {
            if (consumed.has(k) || bodySet.has(k)) continue;
            const cand = finalRows[k];
            const t = cand.left?.text.trim() ?? "";
            if (!t || cand.type !== "del" && cand.type !== "edit" && cand.type !== "extracted") continue;
            const ln = cand.left.line;
            if (ln == null || !sourceFunc || ln < sourceFunc.oldStart || ln > sourceFunc.oldEnd) continue;
            const sim = tokenSimilarity(cand.left.text, br.right.text);
            if (sim > bestSim) {
              bestSim = sim;
              best = k;
            }
          }
          if (best >= 0 && bestSim >= 0.5) {
            const src = finalRows[best];
            if (src.right) finalRows[best] = { ...src, left: void 0, type: "add", markFrom: src.left?.text };
            else consumedSources.add(best);
            consumed.add(best);
            finalRows[j] = { ...br, type: "extracted", left: src.left, connector: { id: groupId, end: "from" }, sameAsSource: true, replacedBy: src.right?.text };
          } else {
            const identicalSource = br.left != null && br.left.text.trim() === br.right.text.trim();
            finalRows[j] = { ...br, type: "extracted", connector: { id: groupId, end: "from" }, sameAsSource: identicalSource };
          }
        }
      }
    }
  }
  for (let k = finalRows.length - 1; k >= 0; k--) if (consumedSources.has(k)) finalRows.splice(k, 1);
  const folds = [];
  let foldKeys = [];
  let foldOldStart = Infinity, foldOldEnd = -1, foldNewStart = Infinity, foldNewEnd = -1;
  const flushFold = () => {
    if (foldKeys.length >= 2) {
      folds.push({
        id: `fold-${foldKeys[0]}`,
        count: foldKeys.length,
        rowKeys: [...foldKeys],
        oldRange: { start: foldOldStart, end: foldOldEnd },
        newRange: { start: foldNewStart, end: foldNewEnd }
      });
    }
    foldKeys = [];
    foldOldStart = Infinity;
    foldOldEnd = -1;
    foldNewStart = Infinity;
    foldNewEnd = -1;
  };
  for (const r of finalRows) {
    const text = r.left?.text.trim() ?? "";
    if (r.type === "move" && r.left && r.right && text.length > 0 && text === r.right.text.trim()) {
      foldKeys.push(r.key);
      foldOldStart = Math.min(foldOldStart, r.left.line);
      foldOldEnd = Math.max(foldOldEnd, r.left.line);
      foldNewStart = Math.min(foldNewStart, r.right.line);
      foldNewEnd = Math.max(foldNewEnd, r.right.line);
    } else {
      flushFold();
    }
  }
  flushFold();
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const r = finalRows[i2];
    if (r.type !== "inlined" || !r.left || !r.right) continue;
    const id = `inl-${r.left.line}-${r.right.line}`;
    finalRows[i2] = { ...r, connector: { id, end: "from" } };
    if (!connectors.some((c) => c.id === id)) connectors.push({ id, kind: "moved", tone: "move" });
  }
  const foldRowKeys = /* @__PURE__ */ new Set();
  for (const f of folds) for (const k of f.rowKeys) foldRowKeys.add(k);
  const moveRowsPerConnector = /* @__PURE__ */ new Map();
  for (const r of finalRows) {
    if (r.type === "move" && r.connector) {
      moveRowsPerConnector.set(r.connector.id, (moveRowsPerConnector.get(r.connector.id) ?? 0) + 1);
    }
  }
  for (let i2 = 0; i2 < finalRows.length; i2++) {
    const r = finalRows[i2];
    if (r.type !== "move" || foldRowKeys.has(r.key)) continue;
    if (r.connector && moveRowsPerConnector.get(r.connector.id) === 1) continue;
    finalRows[i2] = {
      ...r,
      type: (r.left?.text ?? "") === (r.right?.text ?? "") ? "context" : "renamed",
      connector: void 0
    };
  }
  const liveConnectors = /* @__PURE__ */ new Set();
  for (const r of finalRows) if (r.connector) liveConnectors.add(r.connector.id);
  for (let i2 = connectors.length - 1; i2 >= 0; i2--) {
    if (!liveConnectors.has(connectors[i2].id)) connectors.splice(i2, 1);
  }
  return { rows: finalRows, connectors, folds };
}

// plugins/core/src/render.ts
function colorEnabled(mode, env = process.env) {
  if (mode === "never") return false;
  if (mode === "always") return true;
  if (env.NO_COLOR && env.NO_COLOR !== "") return env.FORCE_COLOR ? true : false;
  return true;
}
var SGR = {
  reset: "\x1B[0m",
  bold: "\x1B[1m",
  dim: "\x1B[2m",
  red: "\x1B[31m",
  green: "\x1B[32m",
  yellow: "\x1B[33m",
  chrome: "\x1B[90m",
  cyan: "\x1B[36m",
  // Intra-line emphasis: background so a changed token pops against the line's base colour.
  bgRed: "\x1B[41;97m",
  // red bg, bright text — a deleted token
  bgGreen: "\x1B[42;30m"
  // green bg, dark text — an inserted token
};
function painters(on) {
  if (!on) return Object.fromEntries(Object.keys(SGR).map((k) => [k, (s) => s]));
  return Object.fromEntries(
    Object.entries(SGR).map(([k, code]) => [k, (s) => s ? `${code}${s}${SGR.reset}` : s])
  );
}
var DOC_FAMILIES = /* @__PURE__ */ new Set(["docx", "xlsx", "pptx", "pdf"]);
function renderBody(text, segments, base, P, plain = false) {
  const raw = text ?? "";
  if (!segments?.length) return P[base](raw);
  let out = "";
  for (const s of segments) {
    if (s.op === "ins") out += plain ? `[+${s.text}+]` : P.bgGreen(s.text);
    else if (s.op === "del") out += plain ? `[-${s.text}-]` : P.bgRed(s.text);
    else out += P[base](s.text);
  }
  return out;
}
function charInlineSegments(before, after) {
  const a = Array.from(before), b = Array.from(after);
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i3 = n - 1; i3 >= 0; i3 -= 1) for (let j2 = m - 1; j2 >= 0; j2 -= 1)
    dp[i3][j2] = a[i3] === b[j2] ? dp[i3 + 1][j2 + 1] + 1 : Math.max(dp[i3 + 1][j2], dp[i3][j2 + 1]);
  if (dp[0][0] / Math.max(n, m, 1) < 0.25) return null;
  const segs = [];
  const push2 = (op, ch) => {
    const last = segs[segs.length - 1];
    if (last && last.op === op) last.text += ch;
    else segs.push({ op, text: ch });
  };
  let i2 = 0, j = 0;
  while (i2 < n && j < m) {
    if (a[i2] === b[j]) {
      push2("same", a[i2]);
      i2 += 1;
      j += 1;
    } else if (dp[i2 + 1][j] >= dp[i2][j + 1]) push2("del", a[i2++]);
    else push2("ins", b[j++]);
  }
  while (i2 < n) push2("del", a[i2++]);
  while (j < m) push2("ins", b[j++]);
  return segs;
}
function wordSegments(oldText, newText) {
  const a = oldText.match(/\S+\s*/g) ?? [];
  const b = newText.match(/\S+\s*/g) ?? [];
  const n = a.length, m = b.length;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i3 = n - 1; i3 >= 0; i3 -= 1) for (let j2 = m - 1; j2 >= 0; j2 -= 1)
    dp[i3][j2] = a[i3] === b[j2] ? dp[i3 + 1][j2 + 1] + 1 : Math.max(dp[i3 + 1][j2], dp[i3][j2 + 1]);
  const keepA = /* @__PURE__ */ new Set(), keepB = /* @__PURE__ */ new Set();
  let i2 = 0, j = 0;
  while (i2 < n && j < m) {
    if (a[i2] === b[j]) {
      keepA.add(i2);
      keepB.add(j);
      i2 += 1;
      j += 1;
    } else if (dp[i2 + 1][j] >= dp[i2][j + 1]) i2 += 1;
    else j += 1;
  }
  if (keepA.size === 0 || keepA.size / Math.max(n, m) < 0.25) return null;
  const ordered = [];
  i2 = 0;
  j = 0;
  while (i2 < n || j < m) {
    if (i2 < n && keepA.has(i2)) {
      ordered.push({ op: "same", text: a[i2] });
      i2 += 1;
      j += 1;
      while (j < m && !keepB.has(j)) {
        ordered.push({ op: "ins", text: b[j] });
        j += 1;
      }
    } else if (i2 < n && !keepA.has(i2)) {
      ordered.push({ op: "del", text: a[i2] });
      i2 += 1;
    } else if (j < m) {
      ordered.push({ op: "ins", text: b[j] });
      j += 1;
    }
  }
  return ordered.filter((s) => s.text.length > 0);
}
function mergePairedSegments(lines) {
  const sameOf = (segs) => (segs ?? []).filter((s) => s?.op === "same").map((s) => s.text).join("");
  const delRows = lines.map((l, i2) => ({ l, i: i2 })).filter(({ l }) => l.paired && l.segments?.some((s) => s?.op === "del"));
  const insRows = lines.map((l, i2) => ({ l, i: i2 })).filter(({ l }) => l.paired && l.segments?.some((s) => s?.op === "ins"));
  const used = /* @__PURE__ */ new Set();
  for (const d of delRows) {
    const match = insRows.find((x2) => !used.has(x2.i) && sameOf(x2.l.segments) === sameOf(d.l.segments));
    if (!match) continue;
    used.add(match.i);
    const cur = d.l, next = match.l;
    const firstSame = [];
    const dels = [];
    let seenDel = false;
    for (const s of cur.segments) {
      if (!s) continue;
      if (s.op === "del") seenDel = true;
      if (!seenDel && s.op === "same") firstSame.push({ op: "same", text: s.text });
      else if (s.op === "del") dels.push({ op: "del", text: s.text });
    }
    const ins = [];
    const tailSame = [];
    let seenIns = false;
    for (const s of next.segments) {
      if (!s) continue;
      if (s.op === "ins") seenIns = true;
      if (!seenIns && s.op === "same") continue;
      else if (s.op === "ins") ins.push({ op: "ins", text: s.text });
      else if (s.op === "same") tailSame.push({ op: "same", text: s.text });
    }
    cur._merged = [...firstSame, ...dels, ...ins, ...tailSame];
  }
  const out = [];
  for (let i2 = 0; i2 < lines.length; i2 += 1) {
    const l = lines[i2];
    const m = l._merged;
    if (m) out.push({ ...l, segments: m });
    else if (insRows.some((x2) => x2.i === i2) && used.has(i2)) continue;
    else out.push(l);
  }
  return out;
}
function opLabel(op) {
  switch (op) {
    case "renamed":
      return { tag: "\u91CD\u547D\u540D", p: "cyan" };
    case "move":
      return { tag: "\u79FB\u52A8", p: "chrome" };
    case "update":
      return { tag: "\u4FEE\u6539", p: "yellow" };
    case "insert":
    case "added":
      return { tag: "\u65B0\u589E", p: "green" };
    case "delete":
    case "deleted":
      return { tag: "\u5220\u9664", p: "red" };
    case "reformatted":
      return { tag: "\u4EC5\u683C\u5F0F", p: "dim" };
    case "extracted":
      return { tag: "\u62BD\u53D6\u51FD\u6570", p: "cyan" };
    case "inlined":
      return { tag: "\u5185\u8054\u51FD\u6570", p: "cyan" };
    default:
      return { tag: op, p: "dim" };
  }
}
function renderTerminal(result, opts = {}) {
  const useColor = colorEnabled(opts.color ?? "auto");
  const P = painters(useColor);
  const plain = !useColor;
  const out = [];
  const sem = result.semantic;
  const semHunks = sem?.hunks ?? [];
  const isDoc = DOC_FAMILIES.has(result.family);
  const label = opts.label || result.oldLabel;
  const maxLines = opts.maxLines ?? 240;
  out.push(P.bold(`\u258E${label}`));
  const sym = result.symbols;
  const a = result.ast;
  const touched = sym ? (/* @__PURE__ */ new Set([...sym.added, ...sym.removed])).size : 0;
  const blocks = sem?.hunks?.length ?? result.hunks.length;
  const headBits = [`${blocks} changed block(s)`, `+${result.added}/-${result.removed}`];
  if (touched) headBits.push(`${touched} symbol(s) touched`);
  out.push(`  ${headBits.join(" \xB7 ")}`);
  if (sem?.engine || a?.engine) out.push(`  ${P.chrome("rules-core.wasm")}`);
  if (sym && (sym.added.length || sym.removed.length)) {
    const add = new Set(sym.added);
    const del = new Set(sym.removed);
    let added = 0, changed = 0;
    for (const n of add) if (!del.has(n)) added += 1;
    for (const n of del) if (!add.has(n)) changed += 1;
    out.push(`  ${added}+ / ${changed}~ sym`);
  }
  if (opts.syntax) {
    const parts = [];
    if (a?.updates) parts.push(P.yellow(`~${a.updates} \u6539`));
    if (a?.moves) parts.push(P.chrome(`\u2194${a.moves} \u79FB\u52A8`));
    if (a?.inserts) parts.push(P.green(`+${a.inserts} \u589E`));
    if (a?.deletes) parts.push(P.red(`\u2212${a.deletes} \u5220`));
    const why = [];
    const rn = result.rename;
    if (rn?.all?.length) why.push(rn.all.map((x2) => `\u91CD\u547D\u540D ${x2.from} \u2192 ${x2.to}`).join(" \xB7 "));
    else if (rn) why.push(`\u91CD\u547D\u540D ${rn.from} \u2192 ${rn.to}`);
    if (result.extracted) why.push(`\u62BD\u53D6\u51FD\u6570 ${result.extracted.helper} \u2190 ${result.extracted.caller}`);
    if (result.inlined) why.push(`\u5185\u8054\u51FD\u6570 ${result.inlined.helper} \u2192 ${result.inlined.caller}`);
    if (parts.length) out.push(`  ${parts.join("  ")}`);
    if (why.length) out.push(`  ${P.cyan(why.join(" \xB7 "))}`);
  }
  let printed = 0;
  let lastAnnotation = "";
  const renderLine = (l) => {
    if (printed >= maxLines) return;
    printed += 1;
    const kind = l.kind;
    const oldNo = l.oldNo == null ? "    " : String(l.oldNo).padStart(4);
    const newNo = l.newNo == null ? "    " : String(l.newNo).padStart(4);
    let mark = " ", col = "reset";
    switch (kind) {
      case "move":
        mark = "\u21C5";
        col = "chrome";
        break;
      case "upd-del":
      case "del":
        mark = "\u2212";
        col = "red";
        break;
      case "upd-ins":
      case "ins":
        mark = "+";
        col = "green";
        break;
      case "docupd":
        mark = "~";
        col = "yellow";
        break;
      case "ctx":
        mark = " ";
        col = "dim";
        break;
      default:
        mark = "\xB7";
        col = "dim";
        break;
    }
    const body = renderBody(l.text ?? "", l.segments, col, P, plain);
    const fromLine = l.oldNo != null ? l.oldNo + 1 : l.moveFrom ? l.moveFrom.start + 1 : null;
    const origin = kind === "move" && fromLine != null ? String(fromLine) : "";
    const gutter = `${newNo.trimEnd().padStart(4)} ${origin}${mark}`;
    let annotation = l.annotation ?? (kind === "move" ? "moved" : "");
    if (annotation && annotation === lastAnnotation) annotation = "";
    lastAnnotation = annotation || (kind === "ctx" ? "" : lastAnnotation);
    out.push(`${P[col](gutter)} ${body}${annotation ? "  " + P.chrome(annotation) : ""}`);
  };
  if (semHunks.length) {
    const aligned = alignSplitRows(semHunks).rows;
    const glyph = (t) => t === "move" || t === "move-edit" ? "\u21C5" : t === "inlined" ? "\u2199" : t === "add" || t === "extracted" ? "+" : t === "del" ? "\u2212" : t === "edit" || t === "renamed" ? "~" : " ";
    const tone = (t) => t === "move" || t === "move-edit" ? "chrome" : t === "inlined" ? "cyan" : t === "add" || t === "extracted" ? "green" : t === "del" ? "red" : t === "edit" || t === "renamed" ? "yellow" : "dim";
    const note = (t) => t === "move" || t === "move-edit" ? "moved" : t === "inlined" ? "inlined" : t === "extracted" ? "extracted" : t === "renamed" ? "renamed" : "";
    let lastNote = "";
    let pendingDels = [];
    const printRow = (r, textOverride, segments) => {
      if (printed >= maxLines) return;
      printed += 1;
      const col = tone(r.type);
      const from = (r.type === "move" || r.type === "move-edit" || r.type === "inlined" || r.type === "extracted") && r.left?.line != null ? String(r.left.line) : "";
      const no = r.right?.line == null ? "    " : String(r.right.line).padStart(4);
      const body = renderBody(textOverride ?? r.right?.text ?? r.left?.text ?? "", segments, col, P, plain);
      let annotation = note(r.type);
      if (annotation && annotation === lastNote) annotation = "";
      lastNote = annotation || (r.type === "context" || r.type === "del" ? "" : lastNote);
      out.push(`${P[col](`${no} ${from}${glyph(r.type)}`)} ${body}${annotation ? "  " + P.chrome(annotation) : ""}`);
    };
    const flushDels = () => {
      if (!pendingDels.length) return;
      const texts = pendingDels.map((r) => r.left?.text ?? "");
      printRow(pendingDels[0], texts.length > 1 ? `${texts[0]}  (\u2212${texts.length} lines)` : texts[0]);
      pendingDels = [];
    };
    for (const r of aligned) {
      if (r.type === "del") {
        pendingDels.push(r);
        continue;
      }
      flushDels();
      const before = r.left?.text, after = r.right?.text;
      if (before && after && before !== after) {
        printRow(r, after, charInlineSegments(before, after) ?? void 0);
      } else {
        printRow(r);
      }
    }
    flushDels();
  } else {
    let identicalRows = 0;
    let realRows = 0;
    for (const h of result.hunks) {
      if (printed >= maxLines) break;
      out.push("", P.chrome(h.header));
      if (result.family === "xlsx" && h.lines.some((l) => l.ref)) {
        const byRef = /* @__PURE__ */ new Map();
        const order = [];
        for (const l of h.lines) {
          const c = l;
          if (!c.ref) continue;
          if (!byRef.has(c.ref)) {
            byRef.set(c.ref, { old: "", new: "", ops: [] });
            order.push(c.ref);
          }
          const cell = byRef.get(c.ref);
          cell.ops.push(c.op ?? "");
          if (c.cellOld) cell.old = c.cellOld;
          if (c.cellNew) cell.new = c.cellNew;
        }
        for (const ref of order) {
          if (printed >= maxLines) break;
          const cell = byRef.get(ref);
          const o = cell.old.trim();
          const n = cell.new.trim();
          if (!(o || n)) continue;
          realRows += 1;
          if (o && n) {
            const segs = wordSegments(o, n);
            out.push(`  ${P.yellow(`${ref}:`)} ${segs ? renderBody(`${o} \u2192 ${n}`, segs, "yellow", P, plain) : `${P.red(o)} ${P.chrome("\u2192")} ${P.green(n)}`}`);
          } else if (n) {
            out.push(`  ${P.green(`+ ${ref}: ${n}`)}`);
          } else {
            out.push(`  ${P.red(`\u2212 ${ref}: ${o}`)}`);
          }
        }
        continue;
      }
      const mergedLines = mergePairedSegments(h.lines);
      for (const l of mergedLines) {
        if (printed >= maxLines) break;
        const raw = l.text ?? "";
        if (l.kind === "move") {
          const mv = l;
          const label2 = (n) => result.family === "pptx" ? `\u7B2C ${n} \u9875` : `\u4F4D\u7F6E ${n}`;
          const where = mv.from && mv.to ? `${label2(mv.from)} \u2192 ${label2(mv.to)}  ` : "";
          realRows += 1;
          out.push(`  ${P.chrome(`\u21B3 \u79FB\u52A8  ${where}${raw.trim()}`)}`);
          continue;
        }
        if (l.segments?.length) {
          realRows += 1;
          renderLine({ kind: "docupd", text: raw, segments: l.segments });
          continue;
        }
        if (isDoc) {
          if (l.kind === "insert") {
            realRows += 1;
            renderLine({ kind: "ins", text: raw });
            continue;
          }
          if (l.kind === "delete") {
            realRows += 1;
            renderLine({ kind: "del", text: raw });
            continue;
          }
          const moveHint = raw.match(/^(.*)\s*（第 (\d+) 行 → 第 (\d+) 行）$/);
          if (moveHint) {
            realRows += 1;
            out.push(`  ${P.chrome(`\u21B3 ${moveHint[1].trim()}  ${moveHint[2]} \u2192 ${moveHint[3]}`)}`);
            continue;
          }
          const arrow = raw.match(/^(.*?)\s*→\s*(.*)$/);
          if (arrow && arrow[1].trim() && arrow[2].trim()) {
            if (arrow[1].trim() !== arrow[2].trim()) {
              realRows += 1;
              renderLine({ kind: "del", text: arrow[1].trim() });
              renderLine({ kind: "ins", text: arrow[2].trim() });
            } else {
              identicalRows += 1;
              out.push(`  ${P.dim(`= ${arrow[1].trim()}`)}`);
            }
            continue;
          }
          const onlyNew = raw.match(/^\s*→\s*(.+)$/);
          const onlyOld = raw.match(/^(.+?)\s*→\s*$/);
          if (onlyNew) {
            realRows += 1;
            renderLine({ kind: "ins", text: onlyNew[1] });
            continue;
          }
          if (onlyOld) {
            realRows += 1;
            renderLine({ kind: "del", text: onlyOld[1] });
            continue;
          }
          realRows += 1;
          renderLine({ kind: "docupd", text: raw });
          continue;
        }
        const kind = l.kind === "insert" ? "ins" : l.kind === "delete" ? "del" : l.kind === "update" ? "upd-ins" : "ctx";
        renderLine({ kind, oldNo: l.oldLine, newNo: l.newLine, text: raw });
      }
    }
    if (realRows === 0 && identicalRows > 0) {
      out.push(`  ${P.dim("\u5185\u5BB9\u65E0\u5B9E\u8D28\u53D8\u5316\uFF08\u4EC5\u987A\u5E8F\u8C03\u6574\uFF0C\u6309\u6807\u9898/\u5185\u5BB9\u914D\u5BF9\u540E\u76F8\u540C\uFF09")}`);
    }
  }
  if (opts.ast && result.ast?.before?.hunks?.length) {
    out.push("", P.dim("AST \u5217\u7EA7"));
    for (const h of result.ast.before.hunks.slice(0, 15)) {
      const r0 = h.range;
      const { tag, p } = opLabel(h.operation);
      const loc = r0 ? `${r0.start_row + 1}:${r0.start_column + 1}` : "";
      const target = h.move_target ? ` \u2192 ${h.move_target.start_row + 1}:${h.move_target.start_column + 1}` : "";
      out.push(`  ${P[p](tag.padEnd(5))} ${P.dim(loc + target)}  ${(h.text ?? "").slice(0, 64)}`);
    }
  }
  if (result.truncated) out.push("", P.dim("\u2026 \u8F93\u51FA\u5DF2\u622A\u65AD"));
  if (result.note && result.note !== result.summary) out.push(P.dim(result.note));
  return out.join("\n");
}

// plugins/core/src/index.ts
function definePlugin(m) {
  return m;
}
function formatForTerminal(r, opts = {}) {
  return renderTerminal(r, opts);
}
function readPayload() {
  return readFileSync3(0, "utf8");
}
function firstString(args, keys) {
  for (const k of keys) {
    const v = args[k];
    if (typeof v === "string" && v) return v;
  }
  return null;
}
var EDIT_TOOLS = {
  Edit: { pathKeys: ["file_path", "path"] },
  MultiEdit: { pathKeys: ["file_path", "path"] },
  Write: { pathKeys: ["file_path", "path"] },
  NotebookEdit: { pathKeys: ["notebook_path", "path"] }
};
function snapshotPath(cwd, file) {
  const suffix = path5.extname(file) || ".bin";
  return path5.join(tmpdir(), "diffs-claude", `${Buffer.from(path5.resolve(cwd, file)).toString("base64url")}${suffix}`);
}
function captureBefore(payload) {
  if (!payload.tool_name || !EDIT_TOOLS[payload.tool_name]) return;
  const file = firstString(payload.tool_input ?? {}, EDIT_TOOLS[payload.tool_name].pathKeys);
  if (!file) return;
  const cwd = payload.cwd || process.cwd();
  const abs = path5.resolve(cwd, file);
  const snap = snapshotPath(cwd, file);
  try {
    mkdirSync(path5.dirname(snap), { recursive: true });
    if (existsSync2(abs)) copyFileSync(abs, snap);
  } catch {
  }
}
function discard(file) {
  try {
    rmSync(file, { force: true });
  } catch {
  }
}

// plugins/claude-code/src/index.ts
var manifest = definePlugin({
  id: "claude-code",
  name: "Claude Code hooks + MCP",
  host: "claude-code",
  version: "0.2.0",
  description: "See each Claude Code edit as a diffs.work comparison, in the terminal; diff_compare via MCP.",
  commands: ["hook:claude-pre", "hook:claude-post", "mcp", "config", "install", "uninstall"],
  entry: "lib/bin.js"
});
function runSnapshot() {
  try {
    captureBefore(JSON.parse(readPayload()));
  } catch {
  }
}
async function runPost() {
  let payload;
  try {
    payload = JSON.parse(readPayload());
  } catch {
    return;
  }
  const shape = payload.tool_name ? EDIT_TOOLS[payload.tool_name] : void 0;
  if (!shape) return;
  const args = payload.tool_input ?? {};
  const cwd = payload.cwd || process.cwd();
  const file = firstString(args, shape.pathKeys);
  if (!file) return;
  const abs = path6.resolve(cwd, file);
  if (!existsSync3(abs)) return;
  const snap = snapshotPath(cwd, file);
  if (!existsSync3(snap)) return;
  const suffix = path6.extname(abs);
  const after = `${snap}.after${suffix}`;
  try {
    copyFileSync2(abs, after);
    const r = await compareFiles({ old: snap, new: after });
    process.stdout.write(`${formatForTerminal(r, { label: file, maxLines: 40 })}
`);
  } catch {
  } finally {
    discard(after);
  }
}
function claudeSettings(bin) {
  const pre = `${bin} hook:claude-pre`;
  const post = `${bin} hook:claude-post`;
  return {
    hooks: {
      PreToolUse: [
        {
          matcher: "Edit|MultiEdit|Write|NotebookEdit",
          hooks: [{ type: "command", command: pre }]
        }
      ],
      PostToolUse: [
        {
          matcher: "Edit|MultiEdit|Write|NotebookEdit",
          hooks: [{ type: "command", command: post }]
        }
      ]
    }
  };
}
function mcpAddCommand(cliBin) {
  return `claude mcp add diffs --scope user -- node "${cliBin}" mcp`;
}

// plugins/claude-code/src/bin.ts
var argv = process.argv.slice(2);
var cmd = argv[0] ?? "";
async function main() {
  switch (cmd) {
    case "hook:claude-pre":
      runSnapshot();
      return;
    case "hook:claude-post":
      await runPost();
      return;
    case "mcp": {
      const here = path7.dirname(fileURLToPath3(import.meta.url));
      const cliBin = process.env.DIFFS_CLI ? path7.resolve(process.env.DIFFS_CLI) : path7.resolve(here, "../../../apps/cli/lib/bin.js");
      const { spawn: spawn2 } = await import("node:child_process");
      const child = spawn2(process.execPath, [cliBin, "mcp"], { stdio: "inherit" });
      child.on("exit", (code) => process.exit(code ?? 0));
      return;
    }
    case "config": {
      const here = path7.dirname(fileURLToPath3(import.meta.url));
      const bin = path7.resolve(here, "bin.js");
      console.log(JSON.stringify(claudeSettings(bin), null, 2));
      console.log(`
# MCP (optional):
${mcpAddCommand(path7.resolve(here, "../../../apps/cli/lib/bin.js"))}`);
      console.log(`
# Tool declaration:
${JSON.stringify(DIFF_TOOL, null, 2)}`);
      return;
    }
    case "install":
      console.log(JSON.stringify(claudeSettings(process.argv[1] ?? "<plugin-bin>"), null, 2));
      return;
    case "manifest":
      console.log(JSON.stringify(manifest, null, 2));
      return;
    case "version":
      console.log(manifest.version);
      return;
    default:
      console.error("usage: diffs-plugin-claude <hook:claude-pre|hook:claude-post|mcp|config|install|manifest|version>");
      process.exitCode = 2;
  }
}
main().catch((err2) => {
  console.error(err2 instanceof Error ? err2.message : String(err2));
  process.exitCode = 1;
});
