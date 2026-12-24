// Makes a copy of the built game for a claude.ai artifact, whose host serves pictures, sounds, fonts and text but no .glb, .ktx2 or .bin:
// those go in as base64 text, and a few lines in the page turn them back when they are fetched.
//   node tools/artifact.mjs [../play] <out dir>
import { cpSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const args = process.argv.slice(2),
  out = args.pop(),
  from = args[0] ?? '../play',
  WRAPPED = /\.(glb|ktx2|bin)$/;

/** Runs in the page, before the game. */
const unwrap = () => {
  const real = fetch.bind(self),
    wrapped = /\.(glb|ktx2|bin)$/;
  self.fetch = async (what, how) => {
    const url = what instanceof Request ? what.url : String(what);
    if (!wrapped.test(url)) return real(what, how);
    const got = await real(`${url}.txt`, how ?? (what instanceof Request ? { signal: what.signal } : undefined));
    if (!got.ok) return got;
    const text = await got.text();
    if (Uint8Array.fromBase64) return new Response(Uint8Array.fromBase64(text));
    const raw = atob(text),
      bytes = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
    return new Response(bytes);
  };
};

rmSync(out, { recursive: true, force: true });
cpSync(from, out, { recursive: true });
let files = 0,
  size = 0;
for (const e of readdirSync(out, { recursive: true, withFileTypes: true })) {
  if (!e.isFile()) continue;
  const path = join(e.parentPath, e.name);
  let data = readFileSync(path);
  if (WRAPPED.test(e.name)) {
    data = Buffer.from(data.toString('base64'));
    writeFileSync(`${path}.txt`, data);
    rmSync(path);
  }
  files++;
  size += data.length;
}
const page = join(out, 'index.html'),
  html = readFileSync(page, 'utf8'),
  at = html.indexOf('<script type="module"');
if (at < 0) throw new Error('no module script in index.html');
writeFileSync(page, `${html.slice(0, at)}<script>(${unwrap})()</script>\n${html.slice(at)}`);
console.log(`${files} files, ${(size / 1048576).toFixed(1)} MB in ${out}`);
