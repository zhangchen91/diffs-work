/**
 * Check the DSH desktop app's plugin state without opening its window.
 *
 * The desktop profile cannot be started from the CLI ("managed exclusively by the Electron
 * application"), so for a long time its behaviour could only be inferred from the web app — and the
 * two do not always agree: the desktop reports 0.2.2-rc.5 against this checkout's 0.1.6, and 0.2.2's
 * turnTail supplies no `sessionId`, which mattered.
 *
 * What this does: reads the desktop host's own port, signs the browser cookie from the credential
 * store the app already wrote, and reports
 *   - the release the app is running
 *   - whether @diffs/dsh-plugin is in its boot manifest
 *   - the build stamp inside the bundle it is serving (so "which build is loaded" is answerable)
 *
 * It changes nothing. Run it with the desktop app open:
 *
 *   node scripts/check-desktop-plugin.mjs
 */
import { execFileSync } from "node:child_process";
import { createHash, createHmac } from "node:crypto";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const CREDENTIALS = path.join(homedir(), ".dsh/.credentials.yaml");
const PORTS = [52761, 52762, 52760];

/**
 * Read the browser-session secret the desktop app stored.
 * @returns the secret as bytes.
 */
function readSecret() {
  const text = readFileSync(CREDENTIALS, "utf8");
  const match = /client-connection\/browser-session:[\s\S]*?secret:\s*(\S+)/.exec(text);
  if (match === null) throw new Error(`no browser-session secret in ${CREDENTIALS}`);
  return Buffer.from(match[1], "base64url");
}

/**
 * Sign the cookie the app expects for one authority.
 * @param authority - host:port as the browser would send it.
 * @param secret - the stored secret.
 * @returns a `Cookie` header value.
 */
function cookie(authority, secret) {
  const now = Date.now();
  const payload = { version: 1, authority, issuedAt: now, expiresAt: now + 3_600_000 };
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  const name = `dsh-auth-${createHash("sha256").update(authority).digest("base64url")}`;
  return `${name}=v1.${body}.${signature}`;
}

/**
 * Fetch a page from the app.
 * @param url - absolute URL.
 * @param header - the cookie header.
 * @returns the response text.
 */
async function get(url, header) {
  const response = await fetch(url, { headers: { cookie: header } });
  if (!response.ok) throw new Error(`${url} → ${response.status}`);
  return response.text();
}

async function main() {
  const secret = readSecret();
  let base = null;
  let html = null;
  for (const port of PORTS) {
    const authority = `127.0.0.1:${port}`;
    try {
      html = await get(`http://${authority}/`, cookie(authority, secret));
      base = authority;
      break;
    } catch {
      /* try the next port */
    }
  }
  if (base === null) {
    console.error("the desktop app does not answer on any known port — is it running?");
    process.exit(1);
  }

  const release = /"release":\{"version":"([^"]+)"/.exec(html)?.[1] ?? "unknown";
  const hasPlugin = html.includes("@diffs/dsh-plugin");
  console.log(`host       ${base}`);
  console.log(`release    ${release}`);
  console.log(`plugin     ${hasPlugin ? "in the boot manifest" : "ABSENT from the boot manifest"}`);

  if (!hasPlugin) process.exit(1);

  // The combo URL carries the plugin alongside other bundles; fetch it and read the build stamp.
  const combo = /plugins\/\?\?[^"']*@diffs\/dsh-plugin[^"']*/.exec(html)?.[0]?.replaceAll("&amp;", "&");
  if (combo === undefined) {
    console.log("bundle     combo URL not found");
    return;
  }
  const bundle = await get(`http://${base}/${combo}`, cookie(base, secret));
  const stamp = /20\d{12}/.exec(bundle)?.[0] ?? "none";
  console.log(`build      ${stamp}`);
  console.log(`size       ${bundle.length} bytes`);

  // What the served bundle actually contains. A stale or truncated file still has a URL, so the
  // stamp alone is not enough: check the code paths the card depends on.
  for (const [label, needle] of [
    ["turn-tail seat", "diffs-turn-tail"],
    ["card element", "dsw-diffs-card"],
    ["owner fallback", "seq:"],
  ]) {
    console.log(`contains   ${label.padEnd(16)} ${bundle.includes(needle) ? "yes" : "NO"}`);
  }

  const local = readFileSync(new URL("../apps/dsh-plugin/lib/client.js", import.meta.url), "utf8");
  const localStamp = /20\d{12}/.exec(local)?.[0] ?? "none";
  console.log(`local      ${localStamp}`);
  console.log(stamp === localStamp
    ? "MATCH      the app is serving the build in this checkout"
    : "MISMATCH   the app is serving a different build; client-hmr may not have delivered yet");

  // What the CLIENT arriving proves nothing about the host half: `cards.ts` is what writes the
  // portable payload into each tool result. If it were not running, the client would load, register
  // its seats, and draw nothing — the exact symptom being investigated. The only evidence that the
  // host half works is a session whose tool results carry the payload, so check the newest sessions.
  const sessions = path.join(homedir(), ".dsh/sessions");
  const found = [];
  for (const dir of readdirSync(sessions)) {
    const base = path.join(sessions, dir);
    for (const entry of readdirSync(base)) {
      if (!entry.startsWith("session-")) continue;
      // The log format version is not fixed: this machine holds 381 `v3` files and 51 `v4` ones
      // side by side. Reading only `v3` reported a "newest" that was not the newest, and the card
      // check below would then answer a question about the wrong session.
      for (const version of ["v4", "v3"]) {
        const candidate = path.join(base, entry, `session.${version}.jsonl.zstd`);
        try {
          found.push({ file: candidate, mtime: statSync(candidate).mtimeMs });
          break;
        } catch {
          /* try the older name */
        }
      }
    }
  }
  found.sort((left, right) => right.mtime - left.mtime);
  const newest = found[0];
  console.log(`sessions   ${found.length} total, newest ${new Date(newest?.mtime ?? 0).toISOString()}`);

  // The question a reader actually has is "did a card appear?", and the answer is in the session
  // log: a `tool/result` that carries `diffs.work/portable@1` is a card the host half produced. One
  // decompress of the newest session is enough to answer it, and it is the only check here that
  // measures output rather than packaging.
  if (newest !== undefined) {
    try {
      const text = execFileSync("zstd", ["-dc", newest.file], { maxBuffer: 256 * 1024 * 1024 }).toString("utf8");
      const carried = text.includes("diffs.work/portable@1");
      console.log(`newest     ${carried ? "carries a diffs.work card" : "NO card in its tool results"}`);
    } catch {
      console.log("newest     could not be read (zstd missing?)");
    }
  }
}

await main();