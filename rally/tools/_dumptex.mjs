import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { writeFileSync } from 'node:fs';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]); const out = process.argv[3];
const root = doc.getRoot();
const uses = new Map();
for (const m of root.listMaterials()) for (const [slot, t] of [['base', m.getBaseColorTexture()], ['nrm', m.getNormalTexture()], ['mr', m.getMetallicRoughnessTexture()], ['em', m.getEmissiveTexture()], ['occ', m.getOcclusionTexture()]]) if (t) { if(!uses.has(t)) uses.set(t, []); uses.get(t).push(m.getName()+'.'+slot); }
root.listTextures().forEach((t,i) => { const ext = t.getMimeType().split('/')[1]; const n = `${out}/${i}_${(uses.get(t)||['unused']).join('+').replace(/[^\w.+]/g,'_')}.${ext}`; writeFileSync(n, t.getImage()); console.log(n); });
for (const m of root.listMaterials()) console.log(m.getName(), JSON.stringify(Object.keys(m.listExtensions?.()||{})), m.listExtensions().map(e=>e.extensionName), 'emis', m.getEmissiveFactor());
