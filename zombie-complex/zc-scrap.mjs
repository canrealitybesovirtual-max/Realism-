// Material IDs for every prop kind, for recycling into scrap (the scrap is spent later on building a gun at a workbench).
// MAT: wood, metal, chemicals, plastic, glass. Each kind has its main material (m), what one breaks down into (y: scrap
// units per material, by the real object's make-up and size) and whether you can pick it up and carry it to a recycler
// (pick: small and loose; big furniture, fixtures and wall-mounted things are not pickups, but keep an ID for dismantling).
export const MAT = { wood: 0, metal: 1, chemicals: 2, plastic: 3, glass: 4 };
export const MAT_NAMES = ['wood', 'metal', 'chemicals', 'plastic', 'glass'];

const P = (m, y, pick = true) => ({ m, y, pick });
export const SCRAP = {
  // containers and crates
  cardboard: P('wood', { wood: 1 }), pcrate: P('plastic', { plastic: 2 }), pcrate3: P('plastic', { plastic: 2 }), bcrate: P('plastic', { plastic: 2 }),
  mcrate: P('wood', { wood: 3, metal: 1 }, false), wcrate: P('wood', { wood: 3, metal: 1 }, false), crateA: P('wood', { wood: 4, metal: 1 }, false), crateC: P('wood', { wood: 3 }, false), crateD: P('wood', { wood: 3 }, false),
  jerry: P('metal', { metal: 2, chemicals: 1 }), mjerry: P('metal', { metal: 2, chemicals: 1 }), pjerry: P('plastic', { plastic: 2, chemicals: 1 }),
  drum: P('metal', { metal: 5, chemicals: 2 }, false), drumR: P('metal', { metal: 5 }, false), drumP: P('plastic', { plastic: 4 }, false),
  tub: P('plastic', { plastic: 2 }), pbin: P('plastic', { plastic: 2 }), bin: P('metal', { metal: 2 }), trashbag: P('plastic', { plastic: 1 }),
  suitcase: P('plastic', { plastic: 1, metal: 1 }), cigcase: P('metal', { metal: 1 }), medbox: P('metal', { metal: 1, chemicals: 1 }),
  chest: P('metal', { metal: 6 }, false), toolbox: P('metal', { metal: 2 }), toolcart: P('metal', { metal: 5 }, false), scart: P('metal', { metal: 4 }, false),
  // chemicals: tins, bottles, cans (contents count)
  oiltin: P('chemicals', { chemicals: 1, metal: 1 }), cleantin: P('chemicals', { chemicals: 1, metal: 1 }), rustcan: P('chemicals', { chemicals: 1, metal: 1 }),
  oilcan: P('chemicals', { chemicals: 1, metal: 1 }), lube: P('chemicals', { chemicals: 1, plastic: 1 }), bleach: P('chemicals', { chemicals: 1, plastic: 1 }),
  cleaner5: P('chemicals', { chemicals: 2, plastic: 1 }), gallon: P('chemicals', { chemicals: 1, plastic: 1 }), chemset: P('chemicals', { chemicals: 2, glass: 1 }),
  cement: P('chemicals', { chemicals: 2 }), propane: P('chemicals', { chemicals: 2, metal: 2 }), lpg: P('chemicals', { chemicals: 1, metal: 1 }),
  bunsen: P('metal', { metal: 1 }), medtape: P('plastic', { plastic: 1 }), cigs: P('chemicals', { chemicals: 1 }),
  // glass
  jug: P('glass', { glass: 1 }), crt: P('glass', { glass: 3, plastic: 1, metal: 1 }), specs: P('glass', { glass: 1, metal: 1 }), magnifier: P('glass', { glass: 1, plastic: 1 }),
  binoculars: P('glass', { glass: 1, metal: 1 }), microscope: P('glass', { glass: 1, metal: 2 }), pipelamp: P('glass', { glass: 1, metal: 1 }), searchlight: P('glass', { glass: 1, metal: 2 }),
  // tools and small metal things
  wrench: P('metal', { metal: 1 }), cwrench: P('metal', { metal: 1 }), awrench: P('metal', { metal: 1 }), crowbar: P('metal', { metal: 1 }), sledge: P('metal', { metal: 2, wood: 1 }),
  cutters: P('metal', { metal: 1 }), hacksaw: P('metal', { metal: 1 }), screwdrivers: P('metal', { metal: 1, plastic: 1 }), vice: P('metal', { metal: 3 }),
  torch: P('metal', { metal: 1, glass: 1 }), meter: P('plastic', { plastic: 1, metal: 1 }), radio: P('metal', { metal: 2, glass: 1 }), instrument: P('metal', { metal: 1, glass: 1 }),
  circuit: P('metal', { metal: 1, plastic: 1 }), stapler: P('metal', { metal: 1 }), thermos: P('metal', { metal: 1 }), mthermos: P('metal', { metal: 1 }),
  kettle: P('metal', { metal: 1 }), pot: P('metal', { metal: 1 }), mousetrap: P('wood', { wood: 1, metal: 1 }), gasmask: P('plastic', { plastic: 1, glass: 1 }, false),
  boots: P('plastic', { plastic: 1 }), tees: P('plastic', { plastic: 1 }), clothes: P('plastic', { plastic: 1 }), wetsign: P('plastic', { plastic: 1 }), tape: P('plastic', { plastic: 1 }), dustpan: P('plastic', { plastic: 1 }),   // tees / clothes: textiles, synthetic fibre scrap
  plunger: P('plastic', { plastic: 1, wood: 1 }), broom: P('plastic', { plastic: 1 }), mop: P('metal', { metal: 1, plastic: 1 }), bunk: P('metal', { metal: 4, plastic: 1 }, false), morgue: P('metal', { metal: 8 }, false), clipboard: P('wood', { wood: 1, metal: 1 }), binder: P('plastic', { plastic: 1 }), notepads: P('wood', { wood: 1 }),
  stool: P('metal', { metal: 2 }), stool3: P('metal', { metal: 2 }), chair: P('wood', { wood: 2, metal: 1 }), crutches: P('metal', { metal: 1 }), handtruck: P('metal', { metal: 3 }),
  ladder: P('wood', { wood: 4 }), drainc: P('metal', { metal: 2 }), manhole: P('metal', { metal: 4 }, false),
  // furniture, machines, fixtures: an ID for dismantling, not pickups
  rack: P('metal', { metal: 6 }, false), desk: P('metal', { metal: 8 }, false), filing: P('wood', { wood: 6 }, false), bookshelf: P('wood', { wood: 6 }, false), cabinet: P('metal', { metal: 6 }, false),
  bed: P('metal', { metal: 6 }, false), wheelchair: P('metal', { metal: 4, plastic: 1 }, false), welder: P('metal', { metal: 6 }, false), compressor: P('metal', { metal: 8 }, false),
  genset: P('metal', { metal: 6, chemicals: 1 }, false), drillpress: P('metal', { metal: 8 }, false), locker: P('metal', { metal: 6 }, false), ahu: P('metal', { metal: 10 }, false),
  clock: P('plastic', { plastic: 1, glass: 1 }, false), panel: P('metal', { metal: 3 }, false), jbox: P('metal', { metal: 2 }, false), alarm: P('metal', { metal: 1 }, false), cctv: P('metal', { metal: 1, glass: 1 }, false),
  ext: P('chemicals', { metal: 2, chemicals: 1 }), bunkerdoor: P('metal', { metal: 12 }, false), vent: P('metal', { metal: 1 }, false),
  // user uploads (Dec 3): tanks, pump, shelf, food packaging, machinery pipes
  tankA: P('metal', { metal: 12 }, false), tankB: P('metal', { metal: 12 }, false), tankC: P('metal', { metal: 10 }, false), tankD: P('metal', { metal: 10 }, false),
  cpump: P('metal', { metal: 10 }, false), mshelf: P('metal', { metal: 4 }, false), pipeS1: P('metal', { metal: 3 }, false), pipeS2: P('metal', { metal: 2 }, false), pipeC1: P('metal', { metal: 1 }, false), pipeP1: P('metal', { metal: 5 }, false), pipeP2: P('metal', { metal: 3 }, false),
  fcan1: P('metal', { metal: 1 }), fcan2: P('metal', { metal: 1 }), fcan3: P('metal', { metal: 1 }), fcan4: P('metal', { metal: 1 }), fcan5: P('metal', { metal: 1 }), fcoffee: P('metal', { metal: 1 }),
  fcereal: P('wood', { wood: 1 }), fpasta: P('wood', { wood: 1 }), fsalt: P('wood', { wood: 1 }), fporridge: P('wood', { wood: 1 }), fmatch: P('wood', { wood: 1 }), fpills: P('chemicals', { chemicals: 1 }),
  fdeterg: P('chemicals', { chemicals: 1, wood: 1 }), fdish: P('chemicals', { chemicals: 1, plastic: 1 }), fbleach: P('chemicals', { chemicals: 1, plastic: 1 }), foil: P('glass', { glass: 1 }), fsaus: P('plastic', { plastic: 1 }),
  toilet: P('metal', { metal: 4 }, false), sink: P('metal', { metal: 3 }, false), fluo: P('metal', { metal: 2, glass: 1 }, false),
};
export const scrapOf = k => SCRAP[k] || null;
export const isPickup = k => !!(SCRAP[k] && SCRAP[k].pick);
