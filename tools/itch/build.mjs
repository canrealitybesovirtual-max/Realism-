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
const CFG = JSON.parse(fs.readFileSync(path.join(HERE, 'config.json'), 'utf8'));

// Domain lock (step 3): the page only runs where it is published (itch.io, plus domains in config.json).
// Two copies: a plain script first in <head> (shows the message) and one at the top of the game module
// (throws before anything loads), so removing one is not enough. Host names are stored as char codes.
const HOSTS = CFG.domains.concat(TEST ? CFG.testHosts : []);
const enc = (s) => '[' + [...s].map((c) => c.charCodeAt(0) ^ 23).join(',') + ']';
// Step 5: inside a frame, every page above it must be on an allowed host too (another site cannot embed it).
// Step 7: ownership watermark (proof a copy came from this build), XOR-encoded inside the lock so it is not plain text.
const BUILD_ID = (CFG.owner || 'CQC') + ' build ' + new Date().toISOString().slice(0, 10) + ' ' + (process.env.CQC_COMMIT || '');
const WMARK = enc('\u00a9 ' + (CFG.owner || '') + ' \u00b7 CQC Loop \u00b7 ' + BUILD_ID);
const LOCK_FN = `function(){try{var L=[${HOSTS.map(enc).join(',')}];L.w=${WMARK};` +
  `var ok=function(h){h=String(h||'').toLowerCase();for(var i=0;i<L.length;i++){var d='';for(var j=0;j<L[i].length;j++)d+=String.fromCharCode(L[i][j]^23);` +
  `if(h===d||h.slice(-d.length-1)==='.'+d)return true}return false};` +
  `var hn=function(u){try{return new URL(u).hostname}catch(e){return''}};` +
  `if(!ok(location.hostname))return false;` +
  `if(window.top!==window.self){var ao=location.ancestorOrigins;` +
  `if(ao&&ao.length){for(var k=0;k<ao.length;k++)if(!ok(hn(ao[k])))return false}` +
  `else if(document.referrer&&!ok(hn(document.referrer)))return false}` +
  `return true}catch(e){}return false}`;
const LOCK_HEAD = `<script>(function(){var ok=(${LOCK_FN})();window.__cqcHostOk=ok;if(ok)return;` +
  `var show=function(){document.documentElement.innerHTML='<body style="margin:0;background:#0b0d0f;color:#d8dde2;font:16px/1.5 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center"><div><h1 style="font-size:22px">CQC Loop</h1><p>This copy of the game only runs on its official page on itch.io.</p></div></body>'};` +
  `try{window.stop&&window.stop()}catch(e){}show()})();</script>`;
const LOCK_MOD = `if(!(${LOCK_FN})()||window.__cqcHostOk!==true){throw new Error('CQC: not on its official page')}\n`;   // the head check must have run too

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
  compress: { passes: 2, drop_debugger: true, pure_getters: false, keep_fargs: true, unsafe: false,
    pure_funcs: TEST ? [] : ['console.log', 'console.info', 'console.debug'] },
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
  if (!/<meta charset="utf-8">/.test(html) || !/<script type="module">/.test(html)) throw new Error('index.html: charset meta or the module not found');
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + LOCK_HEAD).replace('<script type="module">', '<script type="module">' + LOCK_MOD);
  // every inline <script> (not src=, not the import map)
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let out = '', last = 0, m, n = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '', body = m[2];
    out += html.slice(last, m.index);
    last = re.lastIndex;
    if (/\bsrc=/.test(attrs) || /importmap/.test(attrs) || !body.trim()) { out += m[0]; continue; }
    if (body.startsWith('(function(){var ok=')) { out += m[0]; continue; }   // the lock: already compact
    const module = /type=["']module["']/.test(attrs);
    const code = await minJs(body, module, 'inline script ' + (++n));
    out += `<script${attrs}>${code}</script>`;
  }
  out += html.slice(last);
  // HTML comments (not inside scripts, already minified) and the build notes
  out = out.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  return out;
}

// GLB: rewrite the JSON chunk with asset.copyright / extras.cqcBuild (padded to 4 bytes with spaces).
function glbMark(buf) {
  if (buf.readUInt32LE(0) !== 0x46546c67) return buf;
  const jl = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== 0x4e4f534a) return buf;
  const j = JSON.parse(buf.subarray(20, 20 + jl).toString('utf8'));
  j.asset = j.asset || {};
  j.asset.copyright = '\u00a9 ' + (CFG.owner || '') + ' \u00b7 CQC Loop';
  j.asset.extras = Object.assign({}, j.asset.extras, { cqcBuild: BUILD_ID });
  let js = Buffer.from(JSON.stringify(j), 'utf8');
  const pad = (4 - (js.length % 4)) % 4;
  if (pad) js = Buffer.concat([js, Buffer.alloc(pad, 0x20)]);
  const rest = buf.subarray(20 + jl);
  const out = Buffer.alloc(12 + 8 + js.length + rest.length);
  buf.copy(out, 0, 0, 12);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(js.length, 12); out.writeUInt32LE(0x4e4f534a, 16);
  js.copy(out, 20); rest.copy(out, 20 + js.length);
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
  } else if (/\.glb$/i.test(r)) {
    fs.writeFileSync(dst, glbMark(fs.readFileSync(f)));
  } else fs.copyFileSync(f, dst);
  files++;
}
console.log(`${TEST ? 'test' : 'release'} build: ${files} files in ${path.relative(REPO, OUT)} (scripts ${(bytesIn / 1e6).toFixed(2)} MB -> ${(bytesOut / 1e6).toFixed(2)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (files > 1000) console.warn('  itch.io allows at most 1000 files in an HTML game');
