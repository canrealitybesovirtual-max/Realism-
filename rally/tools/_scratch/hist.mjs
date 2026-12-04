// z histogram of left-hand samples at x bands
import { NodeIO } from '@gltf-transform/core';
const io = new NodeIO(); const doc = await io.read('../assets-src/owner/driver/source/model.glb');
const p = doc.getRoot().listMeshes()[0].listPrimitives()[0]; const pos = p.getAttribute('POSITION').getArray(), idx = p.getIndices().getArray(); const S = 0.9010244812371779;
const v = i => [pos[i*3]*S, (pos[i*3+1]+1.0)*S, pos[i*3+2]*S];
const pts = []; let seed=1; const r=()=>(seed=(seed*1664525+1013904223)>>>0)/4294967296;
for (let f=0;f<idx.length;f+=3){const a=v(idx[f]),b=v(idx[f+1]),c=v(idx[f+2]); if(a[0]<0.7)continue; const ab=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],ac=[c[0]-a[0],c[1]-a[1],c[2]-a[2]]; const ar=Math.hypot(ab[1]*ac[2]-ab[2]*ac[1],ab[2]*ac[0]-ab[0]*ac[2],ab[0]*ac[1]-ab[1]*ac[0])/2; const n=Math.round(ar*2e6); for(let s=0;s<n;s++){let u=r(),w=r(); if(u+w>1){u=1-u;w=1-w;} pts.push([a[0]+ab[0]*u+ac[0]*w,a[1]+ab[1]*u+ac[1]*w,a[2]+ab[2]*u+ac[2]*w]);}}
for (let x=0.74;x<0.86;x+=0.01){ const b=pts.filter(p=>Math.abs(p[0]-x)<0.005); const h=new Array(30).fill(0); for(const p of b){const k=Math.floor((p[2]+0.14)/0.005); if(k>=0&&k<30)h[k]++;} const yb=b.length?[Math.min(...b.map(p=>p[1])),Math.max(...b.map(p=>p[1]))].map(x=>x.toFixed(3)):'';
 console.log(x.toFixed(2), h.map(c=>c?(c>40?'#':c>10?'+':'.'):' ').join(''), b.length, yb);}
console.log('z axis: -0.14 .. +0.01, 5mm per char');
