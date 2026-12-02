// Run: node validate.mjs   (must print ALL OK before any geometry is built from levels.mjs)
import {W,H,FLOORS,CORE,doorsOf,buildCells,streamReport,BUDGET} from './levels.mjs';
const inR=(p,r)=>p.x>r.x+1e-6&&p.x<r.x+r.w-1e-6&&p.y>r.y+1e-6&&p.y<r.y+r.h-1e-6;
const ov=(a,b)=>Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)>.01&&Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)>.01;
let bad=0;const err=(...m)=>{console.log('ERROR',...m);bad++;};
for(const F of FLOORS){
  const corr=F.corr.map(c=>({x:c[0],y:c[1],w:c[2],h:c[3]})),solid=[...F.rooms,...CORE.stairs,CORE.lift];
  solid.forEach((a,i)=>{
    if(a.x<0||a.y<0||a.x+a.w>W+1e-6||a.y+a.h>H+1e-6)err(F.key,'outside box',a.n);
    for(const b of solid.slice(i+1))if(ov(a,b))err(F.key,'rooms overlap',a.n,'|',b.n);
    for(const c of corr)if(ov(a,c))err(F.key,'room overlaps corridor',a.n);});
  let voids=0;for(let x=.37;x<W;x+=.5)for(let y=.37;y<H;y+=.5)if(![...solid,...corr].some(r=>inR({x,y},r)))voids++;
  if(voids)err(F.key,'unassigned floor area (m²)',voids*.25);
  for(const r of solid)for(const d of doorsOf(r)){const t=d.rot*Math.PI/180;
    if(!inR({x:d.x-.6*Math.sin(t),y:d.y+.6*Math.cos(t)},r))err(F.key,'door does not open into its room',r.n);
    const p={x:d.x+.6*Math.sin(t),y:d.y-.6*Math.cos(t)};
    if(!corr.some(c=>inR(p,c))&&!solid.some(o=>o!==r&&inR(p,o)))err(F.key,'door leads nowhere',r.n);}
  const rp=streamReport(buildCells(F));
  if(rp.unreached.length)err(F.key,'unreachable',rp.unreached.join(', '));
  if(rp.orphan.length)err(F.key,'door not linked to a cell',rp.orphan.join(', '));
  if(rp.now>BUDGET.now)err(F.key,'loaded-now over budget',Math.round(rp.now),rp.nowN);
  if(rp.pre>BUDGET.prefetch)err(F.key,'prefetch over budget',Math.round(rp.pre),rp.preN);
  console.log(`${F.key.padEnd(5)} rooms ${String(F.rooms.length).padStart(3)} · cells ${rp.cells} · fire doors ${rp.portals} · worst now ${Math.round(rp.now)} m² · worst prefetch ${Math.round(rp.pre)} m²`);
}
console.log(bad?`FAIL (${bad})`:'ALL OK');process.exit(bad?1:0);
