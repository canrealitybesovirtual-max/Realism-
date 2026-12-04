import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const doc = await io.read('../../assets-src/owner/driver/source/model.glb');
const p = doc.getRoot().listMeshes()[0].listPrimitives()[0];
console.log(p.listSemantics(), p.getIndices().getArray().constructor.name, p.getAttribute('POSITION').getCount());
const pos = p.getAttribute('POSITION').getArray(); const N = pos.length/3; const S=0.9;
let minY=1e9; for(let i=0;i<N;i++) minY=Math.min(minY,pos[i*3+1]);
const V=[]; for(let i=0;i<N;i++) V.push([pos[i*3]*S, (pos[i*3+1]-minY)*S, pos[i*3+2]*S]);
const H = Math.max(...V.map(v=>v[1])); console.log('H',H.toFixed(3));
// torso / legs cross-sections by y
for (let y=0.0;y<=H;y+=0.05){ const sl=V.filter(v=>Math.abs(v[1]-y)<0.012); if(!sl.length) continue;
  const L=sl.filter(v=>v[0]>0.0), R=sl.filter(v=>v[0]<0.0), mid=sl.filter(v=>Math.abs(v[0])<0.012);
  const st=a=>a.length? [Math.min(...a.map(v=>v[0])),Math.max(...a.map(v=>v[0])),Math.min(...a.map(v=>v[2])),Math.max(...a.map(v=>v[2]))].map(x=>x.toFixed(3)).join(' '):'-';
  console.log(y.toFixed(2),'n',sl.length,'mid',mid.length, mid.length?('z '+Math.min(...mid.map(v=>v[2])).toFixed(3)+'..'+Math.max(...mid.map(v=>v[2])).toFixed(3)):'', '| L', st(L));
}
// arm by x
console.log('--- arm (x>0) y range per x');
for (let x=0.1;x<=0.9;x+=0.025){ const sl=V.filter(v=>Math.abs(v[0]-x)<0.006 && v[1]>1.1); if(!sl.length) continue;
  const ys=sl.map(v=>v[1]), zs=sl.map(v=>v[2]);
  console.log(x.toFixed(3),'n',sl.length,'y',Math.min(...ys).toFixed(3),Math.max(...ys).toFixed(3),'z',Math.min(...zs).toFixed(3),Math.max(...zs).toFixed(3));
}
