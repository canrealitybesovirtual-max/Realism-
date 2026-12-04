import { loadTris, render } from './raster.mjs';
import sharp from 'sharp';
const tris = (await loadTris('../../assets-src/owner/driver/source/model.glb')).filter(t => t.p.every(p => p[0] > 0.62));
const out=[]; for (const v of ['top','front','side']) out.push(await render(tris,{view:v,size:500}).png().toBuffer());
await sharp({create:{width:1500,height:500,channels:3,background:'#000'}}).composite(out.map((b,i)=>({input:b,left:i*500,top:0}))).png().toFile(process.argv[2]);
