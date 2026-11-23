// CQC itch.io build: copies cqc/ to dist-itch/ with every script minified and renamed (terser),
// the dev / test handles removed, and source-only folders left out. The repo stays readable.
//   node tools/itch/build.mjs            release build (no ?dev, no ?legal=skip)
//   node tools/itch/build.mjs --test     same, but keeps ?dev / ?legal=skip so the bot (autorun.js) can drive it
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { minify } from 'terser';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');
const SRC = path.join(REPO, 'cqc');
const TEST = process.argv.includes('--test');
const OUT = path.join(REPO, 'dist-itch', TEST ? 'test' : 'release');

// Left out of the shipped game: tools, raw asset sources, notes.
const SKIP = [/^tools(\/|$)/, /(^|\/)src(\/|$)/, /\.md$/i, /(^|\/)\.DS_Store$/];

// Release: dev / test switches become constant false, so terser drops their code (and the real names they list).
const RELEASE_SUBS = [
  [/\/\[\?&\]dev\\b\/\.test\(QS\)/g, 'false', 37],
  [/\/\[\?&\]legal=skip\\b\/\.test\(location\.search\)/g, 'false', 1],
];

const TERSER = (module) => ({
  module,
  ecma: 2020,
  compress: { passes: 2, drop_debugger: true, pure_getters: false, keep_fargs: true, unsafe: false },
  mangle: { toplevel: module },          // classic scripts share the page's globals: only their inner names are renamed
  format: { comments: false, ascii_only: false },
});

function rel(p) { return path.relative(SRC, p).split(path.sep).join('/'); }
function walk(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (SKIP.some((r) => r.test(rel(p)))) continue;
    if (e.isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

async function minJs(code, module, label) {
  const r = await minify(code, TERSER(module));
  if (!r.code) throw new Error('terser gave no output for ' + label);
  return r.code;
}

function release(code, label) {
  if (TEST) return code;
  for (const [re, to, want] of RELEASE_SUBS) {
    const n = (code.match(re) || []).length;
    if (label === 'index.html' && want && n !== want) console.warn(`  note: ${re} found ${n} times (expected ${want})`);
    code = code.replace(re, to);
  }
  return code;
}

async function buildHtml(html) {
  html = release(html, 'index.html');
  // every inline <script> (not src=, not the import map)
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let out = '', last = 0, m, n = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '', body = m[2];
    out += html.slice(last, m.index);
    last = re.lastIndex;
    if (/\bsrc=/.test(attrs) || /importmap/.test(attrs) || !body.trim()) { out += m[0]; continue; }
    const module = /type=["']module["']/.test(attrs);
    const code = await minJs(body, module, 'inline script ' + (++n));
    out += `<script${attrs}>${code}</script>`;
  }
  out += html.slice(last);
  // HTML comments (not inside scripts, already minified) and the build notes
  out = out.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  return out;
}

const t0 = Date.now();
fs.rmSync(OUT, { recursive: true, force: true });
let bytesIn = 0, bytesOut = 0, files = 0;
for (const f of walk(SRC)) {
  const r = rel(f), dst = path.join(OUT, r);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (r === 'index.html') {
    const src = fs.readFileSync(f, 'utf8'); bytesIn += src.length;
    const o = await buildHtml(src); bytesOut += o.length;
    fs.writeFileSync(dst, o);
  } else if (/\.js$/.test(r) && !r.startsWith('vendor/')) {
    const src = fs.readFileSync(f, 'utf8'); bytesIn += src.length;
    const o = await minJs(release(src, r), false, r); bytesOut += o.length;
    fs.writeFileSync(dst, o);
  } else fs.copyFileSync(f, dst);
  files++;
}
console.log(`${TEST ? 'test' : 'release'} build: ${files} files in ${path.relative(REPO, OUT)} (scripts ${(bytesIn / 1e6).toFixed(2)} MB -> ${(bytesOut / 1e6).toFixed(2)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (files > 1000) console.warn('  itch.io allows at most 1000 files in an HTML game');
