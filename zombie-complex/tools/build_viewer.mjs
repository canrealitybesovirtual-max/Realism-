// Copy the level data/code from levels.mjs into plan-viewer.html (it runs standalone, also from file://).
// node tools/build_viewer.mjs   (run after every change to levels.mjs)
import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('..', import.meta.url);
const lv = readFileSync(new URL('levels.mjs', root), 'utf8').replace(/^export .*$/m, '');
let html = readFileSync(new URL('plan-viewer.html', root), 'utf8');
const a = html.indexOf('/*LEVELS*/'), b = html.indexOf('/*END LEVELS*/');
if (a < 0 || b < 0) throw new Error('markers missing in plan-viewer.html');
html = html.slice(0, a + 10) + '\n' + lv + '\n' + html.slice(b);
writeFileSync(new URL('plan-viewer.html', root), html);
console.log('plan-viewer.html updated');
