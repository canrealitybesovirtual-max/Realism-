// Render sound through the real mixer and save WAVs: node tools/soundcheck.mjs <base url> <out dir> <file.json ...> [--log]
// Two kinds of file (types Scene and Trace in lab/audio.ts):
//   scenes  { "name": { seconds, hour (null = no ambience), distance (m from the cage), events: [{ t, every, until, id, pitch, gain, surface }] } }
//   trace   { seconds, seed, bio0, speed, curtains, ev: [[t, id, pos, gain, pitch, surface]], cam: [[t, position, forward, up]] }: what a played game emitted
import { createRequire } from 'node:module';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename } from 'node:path';
const pw = createRequire('/opt/node-tools/')('playwright'),
  [base, dir, ...files] = process.argv.slice(2).filter(a => a !== '--log');
mkdirSync(dir, { recursive: true });
const b = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] }),
  p = await b.newPage();
let bad = 0;
p.on('console', m => {
  if (m.type() === 'error') {
    bad++;
    console.log('console:', m.text());
  } else if (process.argv.includes('--log')) console.log(m.text());
});
p.on('pageerror', e => {
  bad++;
  console.log('page:', e.message);
});
await p.goto(`${base}/lab/audio.html`);
await p.waitForFunction('window.ready', null, { timeout: 60000 });
const save = (name, base64) => {
  const pcm = Buffer.from(base64, 'base64'),
    h = Buffer.alloc(44);
  h.write('RIFF', 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write('WAVEfmt ', 8);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20);
  h.writeUInt16LE(2, 22);
  h.writeUInt32LE(44100, 24);
  h.writeUInt32LE(176400, 28);
  h.writeUInt16LE(4, 32);
  h.writeUInt16LE(16, 34);
  h.write('data', 36);
  h.writeUInt32LE(pcm.length, 40);
  writeFileSync(`${dir}/${name}.wav`, Buffer.concat([h, pcm]));
  console.log(name);
};
for (const file of files) {
  const data = JSON.parse(readFileSync(file, 'utf8'));
  if (Array.isArray(data.ev)) save(basename(file, '.json'), await p.evaluate(s => window.renderTrace(s), data));
  else for (const [name, scene] of Object.entries(data)) save(name, await p.evaluate(s => window.renderScene(s), scene));
}
await b.close();
process.exit(bad ? 1 : 0);
