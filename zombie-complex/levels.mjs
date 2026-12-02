// Zombie complex level data (game scale). Units: metres. Plan origin = NW outer corner of the box.
// Plan +x = east, plan +y = south. In three.js: world.x = x, world.z = y (north = -Z), world.y = up.
// Single source of truth: edit here, then run  node validate.mjs
const W=160,H=160;
const R=(n,x,y,w,h,t,d)=>({n,x,y,w,h,t,d});
function rowW(x0,y0,h,t,d,spec){let x=x0;return spec.map(([n,w,tt,dd])=>{const r=R(n,x,y0,w,h,tt||t,dd||d);x+=w;return r;});}
function colH(x0,y0,w,t,d,spec){let y=y0;return spec.map(([n,h,tt,dd])=>{const r=R(n,x0,y,w,h,tt||t,dd||d);y+=h;return r;});}
const nums=(p,a,b,w,t)=>Array.from({length:b-a+1},(_,i)=>[p+(a+i),w,t]);
// Three stairs serve every level (as at the Diefenbunker) plus the dead lift. Same position on every level.
const CORE={stairs:[R('STAIR 1',0,70,10,16,'stair','e'),R('STAIR 2',150,70,10,16,'stair','w'),R('STAIR 3',0,134,10,16,'stair','e')],lift:R('LIFT',150,86,10,8,'lift','w')};
function doorsOf(r){
  if(!r.d)return [];
  return r.d.split(',').map(tok=>{
    const m=tok.match(/^([nsewNSEW])(?::([\d.]+))?(!)?$/);const s=m[1].toLowerCase();
    const len=(s==='n'||s==='s')?r.w:r.h,off=m[2]!==undefined?+m[2]:len/2;
    const P={n:[r.x+off,r.y,0],s:[r.x+off,r.y+r.h,180],w:[r.x,r.y+off,-90],e:[r.x+r.w,r.y+off,90]}[s];
    return {x:P[0],y:P[1],rot:P[2],s,dbl:m[1]!==s,d:m[1]!==s?1.8:1,lock:!!m[3]};
  });
}
// Shared outer ring of every level: perimeter rooms + racetrack corridor.
const RACE=[[10,10,140,3,'NORTH CORRIDOR'],[10,10,3,140],[147,10,3,140],[10,147,140,3,'SOUTH CORRIDOR'],[13,76,134,4,'MAIN CORRIDOR']];
const SIDES=()=>[
  ...colH(0,10,10,'store','e',[['Store',30],['Riser',30,'plant']]),
  ...colH(0,86,10,'store','e',[['Store',24],['Elec room',24,'plant']]),
  ...colH(150,10,10,'store','w',[['Store',30],['Riser',30,'plant']]),
  ...colH(150,94,10,'store','w',[['Store',28],['Elec room',28,'plant']])];
const NROW=spec=>rowW(0,0,10,'store','s',spec), SROW=spec=>rowW(0,150,10,'store','n',spec);
const FLOORS=[
{key:'l400',title:'400 Level · Entrance, decon, medical',stairTxt:'DN to 300',tunnel:true,
 note:'Top level. The only way out is the blast tunnel. Contaminated arrivals go airlock → undress → showers before the medical centre. Two escape hatch shafts.',
 corr:[[10,10,52,3,'NORTH CORRIDOR'],[98,10,52,3],[10,10,3,140],[147,10,3,140],[10,147,140,3,'SOUTH CORRIDOR'],[13,76,134,4,'MAIN CORRIDOR'],
  [62,30,36,6,'ENTRY HALL'],[78,36,4,40],[78,80,4,67],[36,13,3,63],[121,13,3,63],[13,112,65,3],[82,112,65,3]],
 rooms:[
  ...rowW(0,0,10,'store','s',[['Store',20,0,'s:15'],['Escape hatch 417A',12,'hatch'],['Store',30]]),
  ...rowW(98,0,10,'store','s',[['Store',30],['Escape hatch 477B',12,'hatch'],['Store',20,0,'s:5']]),
  R('Blast airlock',62,0,20,10,'entry','s'),R('Freight lock',82,0,16,10,'entry','s'),
  R('Undress',62,10,20,10,'entry','s'),R('Decon showers 413B',62,20,20,10,'wc','s'),R('Freight bay',82,10,16,20,'entry','S'),
  ...colH(13,13,23,'med','e',[['Operating room',16],['Laboratory',12],['X-ray',12],['Pharmacy',11],['Dental',12]]),
  ...colH(39,13,23,'ward','w',[['Ward (male)',20],['Ward (female)',18],['Isolation 403A',8],['Isolation 403B',8],['Nurse station',9,'med']]),
  ...colH(62,36,16,'store','e',[['Clothing store',12],['Coverall issue',10],['Control room',18,'cmd']]),
  ...colH(82,36,16,'cmd','w',[['Telecom centre',20],['Secure telecom 424B',20,'cmd','w!']]),
  ...colH(98,13,23,'cmd','e',[['Phone switching',16],['Telecom shop',16,'plant'],['Computer 436A',16],['Admin office',15,'off']]),
  ...colH(124,13,23,'off','w',[['Radios 466A',16,'cmd'],['GG suite 462A',18],['Orderly room 461B',16]]),
  R('Records vault',124,63,23,13,'arm','n!'),
  ...rowW(13,80,32,'off','n',[['Cypher office',16,'cmd'],['Admin pool',33],['Mail room',16]]),
  ...rowW(13,115,32,'store','n',[['Staff lounge',20,'rec'],['Washrooms',15,'wc'],['Janitor',10],['Supply room',20]]),
  ...rowW(82,80,32,'plant','n',[['Comms tech shop',25],['Crypto room',20,'cmd'],['Shift office',20,'off']]),
  ...rowW(82,115,32,'plant','n',[['Battery room',20],['Elec room',15],['Air handling',30]]),
  ...SIDES(),
  ...SROW([['Store',20,0,'n:15'],['Mech room',40,'plant'],['Store',40],['Fan room',40,'plant'],['Store',20,0,'n:5']])],
 water:[],voids:[],blast:[[72,0,'h',4],[90,0,'h',5]],
 marks:[[17,17,'Meds'],[86,60,'EXIT KEY'],[128,66,'Code 4/4'],[63.4,8.6,'Exit keypad'],[171,-5.5,'Chained gate']]},
{key:'l300',title:'300 Level · Government operations',stairTxt:'UP 400 / DN 200',
 note:'War Cabinet, situation and military information centres in a guarded core, ringed by 13 ministerial suites, the PM suite, CBC studio and the OSAX Faraday cage.',
 corr:[...RACE,[36,36,88,4,'RING CORRIDOR'],[36,120,88,4,'RING CORRIDOR'],[36,36,4,88],[120,36,4,88],[78,13,4,23],[78,124,4,23]],
 rooms:[
  ...NROW([['Store',20,0,'s:15'],['Archives',40],['Riser',20,'plant'],['Archives',40],['Store',40]]),
  ...rowW(13,13,23,'off','n',nums('Minister suite ',1,5,13)),
  ...rowW(82,13,23,'off','n',nums('Minister suite ',6,10,13)),
  ...colH(13,36,23,'off','e',[['Dept office 303A',20],['Dept office 303B',20]]),
  ...colH(13,80,23,'off','e',[['Dept office',22],['Dept office',22]]),
  ...colH(124,36,23,'cmd','w',[['OSAX 307B',20,'cmd','w!'],['OSAX 327A',20]]),
  ...colH(124,80,23,'cmd','w',[['CBC studio 344A',24],['CBC control',20]]),
  ...rowW(40,40,36,'cmd','S,n',[['War Cabinet 313A',40],['Cabinet secretariat 332A',40]]),
  ...rowW(40,80,40,'cmd','N,s',[['Military info centre 343A',40],['Situation centre 331A',40]]),
  ...rowW(13,124,23,'off','s',[['PM suite 363A',25],['Minister suite 11',13],['Minister suite 12',13],['Minister suite 13',14]]),
  ...rowW(82,124,23,'bunk','s',[["Women's qtrs 347A",22],["Women's qtrs 347B",22],['Washrooms',21,'wc']]),
  ...SIDES(),
  ...SROW([['Store',20,0,'n:15'],['Plant room',40,'plant'],['Archive',40],['Plant room',40,'plant'],['Store',20,0,'n:5']])],
 water:[],voids:[],blast:[[42,78,'v',4],[118,78,'v',4]],
 marks:[[44,44,'Code 3/4'],[17,128,'Pistol'],[128,84,'Radio log']]},
{key:'l200',title:'200 Level · Quarters and cafeteria',stairTxt:'UP 300 / DN 100',
 note:'Sleeping quarters for 9–21 people each, 28 senior officer rooms, the cafeteria and kitchen, CANEX and laundry. The machinery mezzanine looks down into the 100 Level plant room.',
 corr:[...RACE,[56,13,3,134],[101,13,3,134],[13,27,43,3],[13,58,43,3],[13,112,43,3],[59,112,42,3],[104,112,43,3]],
 rooms:[
  ...NROW([['Store',20,0,'s:15'],['Linen store',40],['Riser',20,'plant'],['Linen store',40],['Store',40]]),
  ...rowW(13,13,14,'soq','s',nums('SOQ ',1,7,43/7)),
  ...rowW(13,30,14,'soq','n',nums('SOQ ',8,14,43/7)),
  ...rowW(13,44,14,'soq','s',nums('SOQ ',15,21,43/7)),
  ...rowW(13,61,15,'soq','n',nums('SOQ ',22,28,43/7)),
  R('Cafeteria',59,13,42,37,'mess','W,E'),R('Kitchen',59,50,27,26,'food','n,s'),R('Food store',86,50,15,26,'food','w'),
  R('Machinery mezzanine 243B',104,13,43,47,'plant','W'),
  ...rowW(104,60,16,'plant','s',[['Workshop',21],['Mezz office',22,'off']]),
  ...rowW(13,80,32,'bunk','n',[['Sleeping 227A',21.5],['Sleeping 227B',21.5]]),
  ...rowW(13,115,32,'bunk','n',[['Sleeping 227C',21.5],['Sleeping 227D',21.5]]),
  ...rowW(59,80,32,'rec','n',[['CANEX',18,'food'],['Laundry',12,'wet'],['Barber',12]]),
  ...rowW(59,115,32,'wc','n',[["Men's washroom",14],["Women's washroom",14],['Showers',14]]),
  ...rowW(104,80,32,'bunk','n',[['Sleeping 227E',21.5],['Sleeping 227F',21.5]]),
  ...rowW(104,115,32,'bunk','n',[['Officers common',21.5,'rec'],['Sleeping 227G',21.5]]),
  ...SIDES(),
  ...SROW([['Store',20,0,'n:15'],['Plant room',40,'plant'],['Store',40],['Plant room',40,'plant'],['Store',20,0,'n:5']])],
 water:[],voids:[[110,20,31,32]],blast:[],
 marks:[[89,53,'Food'],[63,17,'Food'],[129,64,'Code 2/4'],[17,84,'Rifle']]},
{key:'l100',title:'100 Level · Machinery, stores, saferoom',stairTxt:'UP 200 / DN B',
 note:'Lowest main level and the start. Main machinery room (generators, chillers, boiler, pumps). The vault tunnel leaves from the Stair 2 landing to the Bank vault under the helipad. Stairs continue down to the basement.',
 corr:[...RACE,[78,13,4,134],[13,45,65,3],[13,112,65,3],[82,112,65,3]],
 rooms:[
  ...NROW([['Store',20,0,'s:15'],['Intake duct',20,'plant'],['Fuel day tank',40,'plant'],['Exhaust duct',20,'plant'],['Fuel store',40,'plant'],['Store',20,0,'s:5']]),
  ...rowW(13,13,32,'plant','s',[['Saferoom',27,'safe','S'],['Saferoom store',16,'safe','w'],['Filter room',22]]),
  ...rowW(13,48,28,'bunk','n',[['Hot-bunk 147B',22],['Hot-bunk 147C',21],['Battery room',22,'plant']]),
  R('Main machinery room',82,13,65,63,'plant','W,S'),
  ...rowW(13,80,32,'store','n',[['Food stores',25,'food'],['Morgue 161D',20,'med'],['Med stores',20]]),
  ...rowW(13,115,32,'arm','n!',[['Radiac room',17,'cmd','w:25'],['Weapons store',16],['Records vault',16],['Spare parts',16,'store','n']]),
  ...rowW(82,80,32,'plant','n',[['CE workshop',35],['Tool crib',30,'store']]),
  ...rowW(82,115,32,'plant','n',[['Pump room',30],['Sump',15],['Water treatment',20]]),
  ...SIDES(),
  ...SROW([['Store',20,0,'n:15'],['Ramp store',40],['Spare parts',40],['Batteries',40,'plant'],['Store',20,0,'n:5']])],
 out:{corr:[[160,76,16,4,'VAULT TUNNEL'],[176,60,32,4],[176,92,32,4],[176,60,4,36],[204,60,4,36]],rooms:[R('Bank vault',180,64,24,28,'arm','W!')],box:[176,60,32,36],tube:[160,176,76,80]},
 water:[],voids:[],blast:[[160,78,'v',3]],
 marks:[[17,17,'START'],[86,17,'Breaker'],[86,84,'Wrench'],[121,84,'Spare batteries'],[50,119,'Code 1/4'],[34,119,'Guns'],[17,84,'Food'],[183,67.5,'Rare loot']]},
{key:'b',title:'Basement · Reservoirs and drainage (flooded)',stairTxt:'UP to 100',waterLabel:[45,96],
 note:'Below the 100 Level. A cracked reservoir has flooded the whole level to just under knee height: clear, still water in dark galleries. The bolt cutters are down here.',
 corr:[[10,10,140,3,'DRAIN GALLERY'],[10,10,3,140],[147,10,3,140],[10,147,140,3,'DRAIN GALLERY'],[13,76,134,4,'PIPE SPINE'],[78,13,4,134]],
 rooms:[
  ...NROW([['Store',20,0,'s:15'],['Intake sump',20,'plant'],['Cable gallery',40,'plant'],['Exhaust sump',20,'plant'],['Pipe gallery',40,'plant'],['Store',20,0,'s:5']]),
  ...rowW(13,13,63,'plant','s',[['Reservoir 1 (cracked)',40,'res','S'],['Valve room',25]]),
  ...rowW(82,13,63,'plant','s',[['Reservoir 2',40,'res','S'],['Chlorination',25]]),
  ...rowW(13,80,67,'plant','n',[['Sewage ejectors',30],['Sump pit room',35]]),
  ...rowW(82,80,67,'plant','n',[['Pump gallery',35],['Maintenance store',30,'store']]),
  ...SIDES(),
  ...SROW([['Store',20,0,'n:15'],['Grease trap',40,'plant'],['Foundation drain',40,'plant'],['Septic tank',40,'plant'],['Store',20,0,'n:5']])],
 water:[[0,0,160,160]],voids:[],blast:[],
 marks:[[121,84,'BOLT CUTTERS'],[86,84,'Pump controls'],[57,17,'Shutoff valve']]}
];
// ---- Streaming model: every room is a cell; corridors are split into cells by fire doors (portals). ----
const G=.5,GW=216,GH=160,BUDGET={now:6500,prefetch:16000};
function buildCells(F){
  const nx=GW/G,ny=GH/G,grid=new Int32Array(nx*ny).fill(-1),O=F.out||{corr:[],rooms:[]};
  const C=[...F.corr,...O.corr].map(c=>({x:c[0],y:c[1],w:c[2],h:c[3],n:c[4]}));
  const id=(ix,iy)=>iy*nx+ix;
  for(const c of C)for(let iy=Math.round(c.y/G);iy<Math.round((c.y+c.h)/G);iy++)for(let ix=Math.round(c.x/G);ix<Math.round((c.x+c.w)/G);ix++)grid[id(ix,iy)]=-2;
  const rooms=[...F.rooms,...O.rooms,...CORE.stairs,CORE.lift];
  const doors=rooms.flatMap(r=>doorsOf(r));
  const cuts=[];
  for(const c of C){const hz=c.w>=c.h,L=hz?c.w:c.h,a0=hz?c.x:c.y;if(L<=30)continue;const n=Math.ceil(L/26);
    for(let k=1;k<n;k++){const t=a0+L*k/n;let p=null;
      for(let dd=0;dd<=10&&p===null;dd+=.5)for(const s of [t+dd,t-dd]){
        if(s<a0+3||s>a0+L-3)continue;
        const cross=C.some(o=>o!==c&&(hz?(o.x<s+2.5&&o.x+o.w>s-2.5&&o.y<c.y+c.h&&o.y+o.h>c.y):(o.y<s+2.5&&o.y+o.h>s-2.5&&o.x<c.x+c.w&&o.x+o.w>c.x)));
        const near=doors.some(d=>hz?((d.s==='n'||d.s==='s')&&Math.abs(d.x-s)<1.7&&d.y>=c.y-.1&&d.y<=c.y+c.h+.1):((d.s==='e'||d.s==='w')&&Math.abs(d.y-s)<1.7&&d.x>=c.x-.1&&d.x<=c.x+c.w+.1));
        if(!cross&&!near){p=Math.round(s/G)*G;break;}}
      if(p!==null)cuts.push(hz?[p,c.y+c.h/2,'v',c.h]:[c.x+c.w/2,p,'h',c.w]);}}
  const portals=[...cuts,...F.blast];
  for(const [x,y,o,d] of portals){
    if(o==='v'){const ix=Math.round(x/G);for(let iy=Math.round((y-d/2)/G);iy<Math.round((y+d/2)/G);iy++)if(ix>=0&&ix<nx&&iy>=0&&iy<ny&&grid[id(ix,iy)]===-2)grid[id(ix,iy)]=-3;}
    else{const iy=Math.round(y/G);for(let ix=Math.round((x-d/2)/G);ix<Math.round((x+d/2)/G);ix++)if(ix>=0&&ix<nx&&iy>=0&&iy<ny&&grid[id(ix,iy)]===-2)grid[id(ix,iy)]=-3;}}
  const comps=[];
  for(let i=0;i<grid.length;i++)if(grid[i]===-2){const k=comps.length,q=[i];grid[i]=k;let n=0,sx=0,sy=0;
    while(q.length){const j=q.pop();n++;const ix=j%nx,iy=(j-ix)/nx;sx+=ix;sy+=iy;
      for(const [a,b] of [[ix+1,iy],[ix-1,iy],[ix,iy+1],[ix,iy-1]])if(a>=0&&a<nx&&b>=0&&b<ny&&grid[id(a,b)]===-2){grid[id(a,b)]=k;q.push(id(a,b));}}
    const cx=(sx/n+.5)*G,cy=(sy/n+.5)*G,host=C.find(c=>c.n&&cx>=c.x&&cx<=c.x+c.w&&cy>=c.y&&cy<=c.y+c.h);
    comps.push({n:(host?host.n.toLowerCase().replace(/^./,m=>m.toUpperCase()):'Corridor')+' · '+(k+1),area:n*G*G,k});}
  const cells=[...rooms.map(r=>({n:r.n,area:r.w*r.h,r})),...comps.map(c=>({...c,corr:true}))],R=rooms.length;
  const cellAt=(x,y)=>{const ri=rooms.findIndex(r=>x>r.x&&x<r.x+r.w&&y>r.y&&y<r.y+r.h);if(ri>=0)return ri;
    const ix=Math.floor(x/G),iy=Math.floor(y/G);if(ix<0||ix>=nx||iy<0||iy>=ny)return -1;const v=grid[id(ix,iy)];return v>=0?R+v:-1;};
  const adj=cells.map(()=>new Set()),orphanDoors=[];
  const link=(a,b)=>{if(a>=0&&b>=0&&a!==b){adj[a].add(b);adj[b].add(a);}};
  rooms.forEach((r,ri)=>doorsOf(r).forEach(d=>{const t=d.rot*Math.PI/180,o=cellAt(d.x+.6*Math.sin(t),d.y-.6*Math.cos(t));if(o<0)orphanDoors.push(r.n);link(ri,o);}));
  for(const [x,y,o] of portals)o==='v'?link(cellAt(x-.75,y),cellAt(x+G+.75,y)):link(cellAt(x,y-.75),cellAt(x,y+G+.75));
  return {cells,adj,cuts,grid,nx,ny,cellAt,orphanDoors,R};
}
function loadSets(S,i){const a=new Set([i,...S.adj[i]]),b=new Set(a);for(const j of a)for(const k of S.adj[j])b.add(k);return {now:a,pre:b};}
const areaOf=(S,set)=>[...set].reduce((t,i)=>t+S.cells[i].area,0);
function streamReport(S){let worst={now:0,pre:0,nowN:'',preN:''};
  S.cells.forEach((c,i)=>{const L=loadSets(S,i),a=areaOf(S,L.now),b=areaOf(S,L.pre);if(a>worst.now)worst={...worst,now:a,nowN:c.n};if(b>worst.pre)worst={...worst,pre:b,preN:c.n};});
  const seen=new Set([S.R-4]),q=[S.R-4];while(q.length){const i=q.pop();for(const j of S.adj[i])if(!seen.has(j)){seen.add(j);q.push(j);}}
  return {...worst,unreached:S.cells.filter((c,i)=>!seen.has(i)).map(c=>c.n),orphan:S.orphanDoors,cells:S.cells.length,portals:S.cuts.length};
}
export {W,H,G,CORE,FLOORS,RACE,doorsOf,buildCells,loadSets,areaOf,streamReport,BUDGET};
