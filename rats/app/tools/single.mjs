// Makes one page out of the built game that runs with a double click, without a server or the internet:
// pictures, models and sounds go in as base64 text, and the page hands them out when the game fetches them.
//   node tools/single.mjs [../play] <out.html>
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

const args = process.argv.slice(2),
  out = args.pop(),
  from = args[0] ?? '../play',
  TYPE = {
    '.woff2': 'font/woff2',
    '.png': 'image/png',
    '.webp': 'image/webp',
    '.mp3': 'audio/mpeg',
    '.mp4': 'video/mp4',
    '.wasm': 'application/wasm',
    '.json': 'application/json',
    '.js': 'text/javascript',
  },
  inline = path => `data:${TYPE[extname(path)]};base64,${readFileSync(path).toString('base64')}`;

/** Runs in the page, before the game: a file is taken out of the page the first time it is asked for. */
const serve = () => {
  const real = fetch.bind(self),
    kept = new Map();
  self.fetch = async (what, how) => {
    const url = what instanceof Request ? what.url : String(what),
      name = decodeURI(url)
        .replace(/[?#].*$/, '')
        .match(/assets\/.*$/)?.[0],
      from = name && !kept.has(name) && document.querySelector(`script[data-file="${name}"]`);
    if (from) {
      const raw = Uint8Array.fromBase64 ? Uint8Array.fromBase64(from.textContent) : Uint8Array.from(atob(from.textContent), c => c.charCodeAt(0));
      kept.set(name, new Blob([raw], { type: from.dataset.type }));
      from.remove();
    }
    const file = kept.get(name);
    return file ? new Response(file, { headers: { 'Content-Type': file.type, 'Content-Length': file.size } }) : real(what, how);
  };
};

let page = readFileSync(join(from, 'index.html'), 'utf8');
const used = new Set();
/** Swaps one tag of the page for its contents. */
const put = (tag, make) => {
  const m = page.match(tag);
  if (!m) throw new Error(`no ${tag} in index.html`);
  used.add(m[1]);
  page = page.replace(m[0], () => make(readFileSync(join(from, m[1]), 'utf8')));
};
let script = '';
put(/<script type="module"[^>]*src="\.\/([^"]+)"[^>]*><\/script>\n?/, js => ((script = js), ''));
put(
  /<link rel="stylesheet"[^>]*href="\.\/([^"]+)"[^>]*>/,
  css =>
    `<style>${css.replace(/url\(\.\/([^)]+\.woff2)\)/g, (_, f) => (used.add(`assets/${f}`), `url(${inline(join(from, 'assets', f))})`))}</style>`,
);
page = page
  .replace(/<link rel="(manifest|apple-touch-icon)"[^>]*>\n?/g, '')
  .replace(/href="\.\/(icons\/[^"]+)"/g, (_, f) => `href="${inline(join(from, f))}"`);

const files = readdirSync(join(from, 'assets'), { recursive: true, withFileTypes: true })
  .filter(e => e.isFile())
  .map(e => relative(from, join(e.parentPath, e.name)).replaceAll('\\', '/'))
  .filter(f => !used.has(f))
  .map(
    f =>
      `<script type="text/plain" data-file="${f}" data-type="${TYPE[extname(f)] ?? 'application/octet-stream'}">${readFileSync(join(from, f)).toString('base64')}</script>`,
  );
// The start screen comes first, so it shows while the rest of the page is still being read.
page = page.replace(
  '</body>',
  () =>
    `${files.join('\n')}\n<script>(${serve})()</script>\n<script type="module">${script.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--')}</script>\n</body>`,
);
writeFileSync(out, page);
console.log(`${files.length} files in one page, ${(page.length / 1048576).toFixed(1)} MB: ${out}`);
