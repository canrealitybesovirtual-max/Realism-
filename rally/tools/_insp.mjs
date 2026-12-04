import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { getBounds } from '@gltf-transform/core';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read(process.argv[2]);
const root = doc.getRoot();
console.log('ext', root.listExtensionsUsed().map(e=>e.extensionName));
console.log('materials', root.listMaterials().map(m=>`${m.getName()} base=${m.getBaseColorFactor().map(v=>v.toFixed(2))} tex=${!!m.getBaseColorTexture()} nrm=${!!m.getNormalTexture()} mr=${!!m.getMetallicRoughnessTexture()} met=${m.getMetallicFactor()} r=${m.getRoughnessFactor()} alpha=${m.getAlphaMode()}`).join('\n'));
console.log('textures', root.listTextures().map(t=>`${t.getName()||t.getURI()} ${t.getMimeType()} ${t.getSize()} ${(t.getImage()?.byteLength/1024|0)}KB`).join('\n'));
const scene = root.listScenes()[0];
function tris(mesh){let n=0;for(const p of mesh.listPrimitives()){const i=p.getIndices();n+=(i?i.getCount():p.getAttribute('POSITION').getCount())/3}return n}
function walk(node, d){
  const m = node.getMesh();
  const b = m ? getBounds(node) : null;
  const line = '  '.repeat(d)+node.getName()+(m?` [mesh ${m.getName()} tris=${tris(m)} mats=${m.listPrimitives().map(p=>p.getMaterial()?.getName()).join(',')}] min=${b.min.map(v=>v.toFixed(2))} max=${b.max.map(v=>v.toFixed(2))}`:'')+` t=${node.getTranslation().map(v=>v.toFixed(2))} r=${node.getRotation().map(v=>v.toFixed(2))} s=${node.getScale().map(v=>v.toFixed(3))}`;
  console.log(line);
  for(const c of node.listChildren()) walk(c,d+1);
}
for (const n of scene.listChildren()) walk(n,0);
console.log('scene bounds', getBounds(scene));
