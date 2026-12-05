// Credits screen, built from docs/ASSETS.md at runtime so it never drifts from the asset inventory:
// every line of the "Credits" sections and of sections whose heading says CC-BY (attribution required),
// plus the software licences. Anything CC-BY-NC (non-commercial) is flagged "development only":
// it must be replaced before a commercial release (docs/PLAN.md D-2).
import { Modal, el } from './panel.js';

const SOFTWARE = [
  'three.js r170, MIT licence, three.js authors (https://threejs.org)',
  'PeerJS, MIT licence, Michelle Bu, Eric Zhang and contributors (https://peerjs.com)',
  'IWER (Immersive Web Emulation Runtime), MIT licence, Meta Platforms (https://github.com/meta-quest/immersive-web-emulation-runtime)',
];
const CC0 = 'CC0 (no attribution required, thank you): Poly Haven (HDRIs, textures, models), ambientCG (textures), Grab3D (people), BlendKit and freesound contributors listed in docs/ASSETS.md.';
export const isNC = s => /\bNC\b|non-?commercial/i.test(s);
// Pure parser (tested in Node): markdown -> [{ title, groups: [{ head, nc, items: [{ text, nc }] }] }]
export function parseCredits(md) {
  const out = []; let sec = null, grp = null;
  for (const raw of String(md).split(/\r?\n/)) {
    const line = raw.trim();
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) {
      // a heading that points back at the credits ("... CC-BY 4.0, credits above") is processing notes, not credits
      const t = h[2], want = !/credits? (above|below)|see credits/i.test(t) && (/credit/i.test(t) || (/CC[- ]?BY/i.test(t) && !/needs owner|reject|research/i.test(t)));
      sec = want ? { title: t.replace(/\s*\(.*\)\s*$/, ''), groups: [] } : null; grp = null; if (sec) out.push(sec); continue;
    }
    if (!sec || !line || line.startsWith('|')) continue;
    const item = /^[-*]\s+(.*)$/.exec(line);
    if (item) {
      if (/not used\b/i.test(item[1]) && !/CC[- ]?BY/i.test(item[1])) continue;   // listed in the inventory but not shipped
      if (!grp) sec.groups.push(grp = { head: '', nc: false, items: [] });
      grp.items.push({ text: item[1], nc: isNC(item[1]) || grp.nc }); continue;
    }
    if (/concept image only|reference only/i.test(line)) continue;   // looked at, nothing from it ships
    if (/CC[- ]?BY/i.test(line)) {                       // a paragraph naming a licence: an author block or a single credit
      if (/:\s*$/.test(line)) sec.groups.push(grp = { head: line.replace(/:\s*$/, ''), nc: isNC(line), items: [] });
      else sec.groups.push(grp = { head: '', nc: false, items: [{ text: line, nc: isNC(line) }] });
    }
  }
  return out.filter(s => s.groups.some(g => g.items.length || g.head));
}
// markdown-ish text -> DOM nodes with links ([t](u) and bare URLs)
function rich(text) {
  const frag = document.createDocumentFragment(), re = /\[([^\]]+)\]\((https?:[^)\s]+)\)|(https?:\/\/[^\s),]+)/g;
  let i = 0, m;
  while ((m = re.exec(text))) {
    frag.append(text.slice(i, m.index));
    const url = m[2] || m[3]; frag.append(el('a', { href: url, target: '_blank', rel: 'noopener', textContent: m[1] || url }));
    i = m.index + m[0].length;
  }
  frag.append(text.slice(i)); return frag;
}
let modal = null;
export async function openCredits({ onClose, url = new URL('../../docs/ASSETS.md', import.meta.url) } = {}) {
  if (!modal) modal = new Modal('uiCredits', 'Credits', null, { iconName: 'info' });
  modal.onClose = onClose;
  modal.body.replaceChildren(el('div', { className: 'muted', textContent: 'Loading credits…' }));
  modal.open();
  let secs = [], err = '';
  try { const r = await fetch(url); if (!r.ok) throw new Error('HTTP ' + r.status); secs = parseCredits(await r.text()); } catch (e) { err = 'Could not load docs/ASSETS.md (' + (e.message || e) + ').'; }
  const nodes = [el('div', { className: 'muted', textContent: 'Rally VR: procedural stages, physics and code by the project. Assets under Creative Commons Attribution (CC-BY) are credited here as their licences require.' })];
  if (err) nodes.push(el('p', { textContent: err }));
  const ncAny = secs.some(s => s.groups.some(g => g.nc || g.items.some(i => i.nc)));
  if (ncAny) nodes.push(el('p', {}, el('span', { className: 'ui-nc', textContent: 'NC' }), 'Non-commercial (CC-BY-NC) assets are for development only and must be replaced before any commercial release.'));
  for (const s of secs) {
    nodes.push(el('h3', { textContent: s.title }));
    for (const g of s.groups) {
      if (g.head) nodes.push(el('div', {}, g.nc ? el('span', { className: 'ui-nc', textContent: 'NC · dev only' }) : null, rich(g.head)));
      if (g.items.length) nodes.push(el('ul', { className: 'ui-credits' }, g.items.map(i => el('li', {}, i.nc ? el('span', { className: 'ui-nc', textContent: 'NC · dev only' }) : null, rich(i.text)))));
    }
  }
  nodes.push(el('h3', { textContent: 'Free assets (CC0)' }), el('div', { className: 'ui-credits', textContent: CC0 }));
  nodes.push(el('h3', { textContent: 'Software' }), el('ul', { className: 'ui-credits' }, SOFTWARE.map(t => el('li', {}, rich(t)))));
  if (modal.isOpen) { modal.body.replaceChildren(...nodes); modal.body.querySelector('a')?.blur(); }
  return modal;
}
