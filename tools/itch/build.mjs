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

// Step 9: tamper seal. The game module hashes its own text (FNV-1a over document's module script, with the stored hash
// read as 00000000) before anything runs; the head script does the same at DOMContentLoaded. Load time only (~3 MB once).
const fnv = (t) => { let h = 2166136261; for (let k = 0; k < t.length; k++) { h ^= t.charCodeAt(k); h = Math.imul(h, 16777619); } return h >>> 0; };
const SEAL_CHECK = `(function(){var s=document.querySelector('script[type="module"]')||document.getElementById('cqcGame');if(!s)return false;var t=s.textContent,m='"cq'+'h:',i=t.indexOf(m);if(i<0)return false;` +
  `var h0=t.substr(i+5,8);t=t.slice(0,i+5)+'00000000'+t.slice(i+13);var h=2166136261;for(var k=0;k<t.length;k++){h^=t.charCodeAt(k);h=Math.imul(h,16777619)}` +
  `return('0000000'+(h>>>0).toString(16)).slice(-8)===h0})()`;
const SEAL_FN = `var __cqcSeal="cqh:00000000";if(!${SEAL_CHECK})throw new Error('CQC: game files were changed');\n`;
const SEAL_HEAD = `<script>document.addEventListener('DOMContentLoaded',function(){try{if(!${SEAL_CHECK})throw 0}catch(e){document.documentElement.innerHTML='<body style="margin:0;background:#0b0d0f;color:#d8dde2;font:16px/1.5 system-ui,sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center"><div><h1 style="font-size:22px">CQC Loop</h1><p>The game files were changed. Download it again from its official page on itch.io.</p></div></body>'}})</script>`;

// Left out of the shipped game: tools, raw asset sources, notes.
const SKIP = [/^tools(\/|$)/, /^bot(\/|$)/, /(^|\/)src(\/|$)/, /\.md$/i, /(^|\/)\.DS_Store$/];

// Release: dev / test switches become constant false, so terser drops their code (and the real names they list).
// Step 8: model scrambling. Every shipped .glb is XORed with an xorshift32 stream (key per build, seed per file) behind a
// 'CQX1' header; the game's cqxOpen (cqc/index.html, in netBuf) undoes it at load. Load-time cost only (~10 ms / 10 MB).
const CQX_K = (crypto.getRandomValues(new Uint32Array(1))[0] | 1) >>> 0;
function cqxSeal(buf) {
  let s0 = (crypto.getRandomValues(new Uint32Array(1))[0] | 1) >>> 0;
  const n = buf.length, out = Buffer.alloc(n + 8);
  out.writeUInt32LE(0x31585143, 0); out.writeUInt32LE((s0 ^ CQX_K) >>> 0, 4);
  const body = new Uint8Array(n); body.set(buf);
  const w = n >> 2, d = new Uint32Array(body.buffer, 0, w);
  let s = s0;
  for (let i = 0; i < w; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; d[i] ^= s; }
  for (let i = w * 4; i < n; i++) { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; body[i] ^= s & 255; }
  Buffer.from(body.buffer).copy(out, 8);
  return out;
}
const RELEASE_SUBS = [
  [/\/\[\?&\]dev\\b\/\.test\(QS\)/g, 'false', 43],
  [/const LEARNBOT_ON = true;/g, 'const LEARNBOT_ON = false;', 1],   // Auto run (the learning bot): source builds only (cqc/bot is skipped)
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

// 2.88: the game module waits in a text/x-cqc-game tag until the device pick, which runs a copy of it as a module
const GAME_TAG = '<script type="text/x-cqc-game" id="cqcGame">';
async function buildHtml(html) {
  if (html.split('const CQX_K = 0;').length !== 2) throw new Error('index.html: CQX_K not found once');
  html = html.replace('const CQX_K = 0;', `const CQX_K = ${CQX_K};`);   // this build's model key (step 8)
  html = release(html, 'index.html');
  if (!/<meta charset="utf-8">/.test(html) || html.split(GAME_TAG).length !== 2) throw new Error('index.html: charset meta or the module not found');
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + LOCK_HEAD + SEAL_HEAD).replace(GAME_TAG, GAME_TAG + LOCK_MOD);
  // every inline <script> (not src=, not the import map)
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let out = '', last = 0, m, n = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '', body = m[2];
    out += html.slice(last, m.index);
    last = re.lastIndex;
    if (/\bsrc=/.test(attrs) || /importmap/.test(attrs) || !body.trim()) { out += m[0]; continue; }
    if (body.startsWith('(function(){var ok=')) { out += m[0]; continue; }   // the lock: already compact
    const module = /type=["'](module|text\/x-cqc-game)["']/.test(attrs);
    let code = await minJs(body, module, 'inline script ' + (++n));
    if (module) code = SEAL_FN + code;   // step 9: the module checks its own text (hash filled in below)
    out += `<script${attrs}>${code}</script>`;
  }
  out += html.slice(last);
  // HTML comments (not inside scripts, already minified) and the build notes
  out = out.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
  // Step 9: hash the shipped module text (with the hash itself as 00000000) and write it in. Changed game code = no start.
  const mi = out.indexOf(GAME_TAG) + GAME_TAG.length, me = out.indexOf('</script>', mi);
  const h = fnv(out.slice(mi, me)).toString(16).padStart(8, '0');
  if (out.split('"cqh:00000000"').length !== 2) throw new Error('seal marker not found once');
  return out.replace('"cqh:00000000"', `"cqh:${h}"`);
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

// 3.03: cqc/index-xbox.html is the Nov 11 build kept for the Xbox. Same lock and minify; its fetch shim unscrambles models.
async function buildXboxHtml(html) {
  if (html.split('var CQXK=0;').length !== 2) throw new Error('index-xbox.html: CQXK not found once');
  html = html.replace('var CQXK=0;', `var CQXK=${CQX_K};`);
  html = release(html, 'index-xbox.html');
  const MT = '<script type="module">';
  if (!/<meta charset="utf-8">/.test(html) || html.split(MT).length !== 2) throw new Error('index-xbox.html: charset meta or the module not found');
  html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">' + LOCK_HEAD).replace(MT, MT + LOCK_MOD);
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/g;
  let out = '', last = 0, m, n = 0;
  while ((m = re.exec(html))) {
    const attrs = m[1] || '', body = m[2];
    out += html.slice(last, m.index); last = re.lastIndex;
    if (/\bsrc=/.test(attrs) || /importmap/.test(attrs) || !body.trim() || body.startsWith('(function(){var ok=')) { out += m[0]; continue; }
    out += `<script${attrs}>${await minJs(body, /type=["']module["']/.test(attrs), 'xbox inline script ' + (++n))}</script>`;
  }
  out += html.slice(last);
  return out.replace(/<!--(?!\[if)[\s\S]*?-->/g, '');
}

// The service worker gets this build's own BUILD (a new cache, so the new sw.js always installs) and REKEY: the models are
// scrambled with a new key every build (CQX_K), so the ones an older build kept must not be served to the new page.
function swBuild(src) {
  const re = /const BUILD = '([^']+)';/;
  if (!re.test(src) || src.split('const REKEY = false;').length !== 2) throw new Error('sw.js: BUILD / REKEY not found once');
  return src.replace(re, (m, b) => `const BUILD = '${b}-${CQX_K.toString(36)}';`).replace('const REKEY = false;', 'const REKEY = true;');
}

const SHIP_COMPLEX = process.argv.includes('--complex');   // Complex Escape ships only when asked (else 'coming soon')
const t0 = Date.now();
fs.rmSync(OUT, { recursive: true, force: true });
let bytesIn = 0, bytesOut = 0, files = 0;
for (const f of walk(SRC)) {
  const r = rel(f), dst = path.join(OUT, r);
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  if (r === 'index.html') {
    let src = fs.readFileSync(f, 'utf8'); bytesIn += src.length;
    if (!src.includes("import('../zombie-complex/zc-world.mjs')")) throw new Error('index.html: the Zombie Complex import moved');
    src = src.split("import('../zombie-complex/").join("import('./zombie-complex/");   // the complex ships beside the game here (every module of it)
    if (!SHIP_COMPLEX) {   // Complex Escape not in the release yet: 'coming soon' on the title, never loaded
      for (const [k, v] of [['const CPX_SOON = false;', 'const CPX_SOON = true;'], ['const MAP_SOON = { complex: false };', 'const MAP_SOON = { complex: true };']]) {
        if (src.split(k).length !== 2) throw new Error('index.html: ' + k + ' not found once'); src = src.replace(k, v);
      }
    }
    const o = await buildHtml(src); bytesOut += o.length;
    fs.writeFileSync(dst, o);
  } else if (r === 'index-xbox.html') {
    const src = fs.readFileSync(f, 'utf8'); bytesIn += src.length;
    const o = await buildXboxHtml(src); bytesOut += o.length;
    fs.writeFileSync(dst, o);
  } else if (/\.js$/.test(r) && !r.startsWith('vendor/')) {
    let src = fs.readFileSync(f, 'utf8'); bytesIn += src.length;
    if (r === 'sw.js') src = swBuild(src);
    const o = await minJs(release(src, r), false, r); bytesOut += o.length;
    fs.writeFileSync(dst, o);
  } else if (/\.glb$/i.test(r)) {
    fs.writeFileSync(dst, cqxSeal(glbMark(fs.readFileSync(f))));
  } else fs.copyFileSync(f, dst);
  files++;
}
// ZOMBIE COMPLEX map: its runtime goes in zombie-complex/ beside the game (the game imports it only when the map is
// picked). Scripts minified; prop textures shipped as KTX2 only, packed one file per prop kind and size (ph/, ph/q/), so
// the build stays under itch.io's 1000 files.
if (SHIP_COMPLEX) {
  const ZC = path.join(REPO, 'zombie-complex'), ZO = path.join(OUT, 'zombie-complex');
  const JS = ['zc-world.mjs', 'zc-build.mjs', 'zc-look.mjs', 'zc-light.mjs', 'zc-props.mjs', 'levels.mjs', 'rooms100.mjs', 'props-dims.mjs', 'zc-scrap.mjs', 'zc-settle.mjs', 'zc-probe.mjs', 'zc-mirror.mjs', 'zc-decals.mjs'];
  const put = (r, data) => { const d = path.join(ZO, r); fs.mkdirSync(path.dirname(d), { recursive: true }); fs.writeFileSync(d, data); files++; };
  for (const f of JS) {
    let src = fs.readFileSync(path.join(ZC, f), 'utf8');
    if (f === 'zc-props.mjs') {
      if (!src.includes("const PHPACK = null;") || !src.includes("'../cqc/vendor/three/examples/jsm/libs/basis/'")) throw new Error('zc-props.mjs: pack / transcoder hooks moved');
      src = src.replace("const PHPACK = null;", "const PHPACK = 'phpack.json';").replace("'../cqc/vendor/three/examples/jsm/libs/basis/'", "'../vendor/three/examples/jsm/libs/basis/'");
    }
    put(f, await minJs(src, true, 'zombie-complex/' + f));
  }
  for (const d of ['bake', 'textures', 'models/kit']) for (const f of walk(path.join(ZC, d))) put(path.relative(ZC, f).split(path.sep).join('/'), fs.readFileSync(f));
  for (const f of ['kit.json', 'kit.bin', 'ph.json', 'ph.bin', 'extinguisher.bin', 'ext_map.jpg', 'ext_orm.png', 'CREDITS.txt']) put('models/' + f, fs.readFileSync(path.join(ZC, 'models', f)));
  const ix = {}, packs = new Map();
  for (const [dir, tag] of [['ph', ''], ['ph/q', '_q']]) for (const f of fs.readdirSync(path.join(ZC, 'models', dir)).filter((n) => n.endsWith('.ktx2'))) {
    const kind = f.replace(/_\d+_[a-z]+\.ktx2$/, ''), name = 'phpack/' + kind + tag + '.bin';
    if (!packs.has(name)) packs.set(name, []);
    packs.get(name).push([dir + '/' + f, fs.readFileSync(path.join(ZC, 'models', dir, f))]);
  }
  for (const [name, list] of packs) { let off = 0; for (const [k, b] of list) { ix[k] = [name, off, b.length]; off += b.length; } put('models/' + name, Buffer.concat(list.map((x) => x[1]))); }
  put('models/phpack.json', JSON.stringify(ix));
}
console.log(`${TEST ? 'test' : 'release'} build: ${files} files in ${path.relative(REPO, OUT)} (scripts ${(bytesIn / 1e6).toFixed(2)} MB -> ${(bytesOut / 1e6).toFixed(2)} MB) in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
if (files > 1000) console.warn('  itch.io allows at most 1000 files in an HTML game');
