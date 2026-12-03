// Floor 100 room purposes and inventories (FLOOR100_BRIEF.md phases 1-2). The 1999 plans name only some 100 Level
// rooms; the many plain "store" codes become distinct, real bunker logistics stores so no two read the same. Keyed by
// room name (+ '#2', '#3' for repeated names, in plan order). zc-build furnishing uses `base` (behaviour: shelf fill,
// wall items), `w` (wall-group weights), `goods` (small things on shelves) and `must` (groups placed first, so the
// room always has its primary equipment). `req` is the inventory the audit checks ([kind or a|b alternatives, count]);
// kinds not in the prop library (e.g. 'tank') count as missing until an asset is found or built.
export const PURPOSES = {
  linen: { name: 'Bedding and linen store', base: 'store', fill: 0.9, w: { rack: 2, mshelf: 2, boxes: 3, pcrates: 1, cabinet: 1 }, goods: ['cardboard', 'cardboard', 'cardboard', 'pcrate', 'bcrate', 'suitcase'], must: ['rack', 'rack', 'boxes'], req: [['rack', 2], ['cardboard', 4], ['cabinet', 1]] },
  uniform: { name: 'Clothing and uniform store (QM)', base: 'store', fill: 0.92, w: { rack: 3, cabinet: 1, boxes: 1, boots: 0.6 }, goods: ['clothes', 'tees', 'clothes', 'tees', 'cardboard', 'clothes'], must: ['desk', 'cabinet', 'rack', 'rack', 'rack', 'boots', 'rack'], req: [['rack', 3], ['clothes|tees', 12], ['desk', 1], ['cabinet', 1], ['boots', 1]] },
  janitor: { name: 'Janitor closet', base: 'store', w: { tub: 1, wet: 1, bin: 1, rack: 1, mop: 1 }, goods: ['bleach', 'cleaner5', 'fbleach', 'fdish', 'fdeterg', 'dustpan', 'plunger', 'fbleach'], must: ['rack', 'tub', 'mop', 'wet'], req: [['rack', 1], ['tub', 1], ['mop|broom', 1], ['bleach|cleaner5|fbleach|fdish|fdeterg', 3]] },
  medsupply: { name: 'Medical supply store', base: 'store', fill: 0.8, w: { rack: 2, mshelf: 2, cabinet: 1.5, boxes: 1, wheelchair: 0.3, crutches: 0.4 }, goods: ['medbox', 'medbox', 'fpills', 'fpills', 'medtape', 'gallon', 'chemset', 'cardboard', 'bleach', 'fpills'], must: ['mshelf', 'rack', 'cabinet'], req: [['rack|mshelf', 2], ['cabinet', 1], ['medbox', 2], ['fpills', 3]] },
  rations: { name: 'Ration store (canned)', base: 'food', fill: 0.85, w: { rack: 4, mshelf: 2, bcrates: 1.5, pcrates: 1 }, goods: ['fcan2', 'fcan3', 'fcan4', 'fcan5', 'fcan2', 'fcan3', 'fcan4', 'fcan5', 'fporridge', 'fcoffee', 'cardboard', 'gallon', 'fmatch'], must: ['rack', 'mshelf', 'rack', 'bcrates'], req: [['rack|mshelf', 3], ['fcan2|fcan3|fcan4|fcan5', 10], ['bcrate|pcrate3', 1]] },
  dryfood: { name: 'Dry food store', base: 'food', fill: 0.85, w: { rack: 4, mshelf: 2, boxes: 2, pcrates: 1 }, goods: ['fcereal', 'fpasta', 'fsalt', 'fporridge', 'fcoffee', 'cardboard', 'cardboard', 'fcereal', 'fpasta'], must: ['rack', 'mshelf', 'rack', 'boxes', 'pcrates', 'boxes'], req: [['rack|mshelf', 3], ['fcereal|fpasta|fsalt|fporridge', 10]] },
  waterchem: { name: 'Water treatment chemical store', base: 'store', w: { drumsP: 2, pcrates: 1, rack: 2, tub: 1 }, goods: ['gallon', 'cleaner5', 'bleach', 'pjerry', 'chemset', 'gallon', 'pjerry'], must: ['drumsP', 'rack'], wall: [['gasmask', 1.5]], req: [['drumP', 2], ['rack', 1], ['gallon|cleaner5', 2]] },
  elecspares: { name: 'Electrical spares store', base: 'store', w: { rack: 3, chest: 1, scart: 1, boxes: 1 }, goods: ['circuit', 'tape', 'meter', 'cardboard', 'toolbox', 'circuit', 'pipelamp', 'circuit', 'meter'], must: ['rack', 'rack', 'scart'], wall: [['panel', 1.15], ['jbox', 1.5]], req: [['rack', 2], ['circuit', 2], ['panel|jbox', 1]] },
  plumbspares: { name: 'Plumbing and mechanical spares', base: 'store', w: { rack: 3, chest: 1, boxes: 1, mjerry: 0.5, pipes: 1 }, goods: ['drainc', 'awrench', 'cwrench', 'wrench', 'cardboard', 'oilcan', 'pipeC1', 'drainc', 'cwrench'], must: ['rack', 'pipes', 'rack', 'chest'], req: [['rack', 2], ['chest', 1], ['pipeS2', 3], ['drainc|awrench|cwrench', 2]] },
  stationery: { name: 'Stationery and forms store', base: 'records', fill: 0.9, w: { rack: 3, filing: 2, boxes: 2, bookshelf: 1 }, goods: ['binder', 'clipboard', 'notepads', 'cardboard', 'binder', 'notepads', 'cardboard', 'stapler'], must: ['rack', 'rack', 'filing', 'boxes', 'bookshelf'], req: [['rack', 2], ['filing', 1], ['binder|notepads', 3]] },
  paintlube: { name: 'Paint, oil and lubricant store', base: 'store', fill: 0.85, w: { rack: 3, drums: 2, mjerry: 1, pcrates: 0.5 }, goods: ['oiltin', 'cleantin', 'rustcan', 'oilcan', 'lube', 'gallon', 'oiltin', 'cleantin'], must: ['rack', 'drums', 'rack', 'rack', 'mjerry', 'drums'], wall: [['gasmask', 1.5]], req: [['rack', 1], ['drum|drumR', 2], ['oiltin|oilcan|lube', 3]] },
  toolcrib: { name: 'Tool crib', base: 'workshop', fill: 0.85, w: { rack: 2, chest: 2, toolcart: 2, bench: 1 }, goods: ['toolbox', 'wrench', 'cwrench', 'awrench', 'screwdrivers', 'hacksaw', 'meter', 'tape', 'toolbox', 'wrench', 'pipelamp', 'oilcan'], must: ['chest', 'toolcart', 'rack'], req: [['chest', 1], ['toolcart', 1], ['rack', 1], ['toolbox', 1]] },
  riser: { name: 'Electrical riser closet', base: 'plant', w: { jbox: 1 }, goods: null, must: [], wall: [['panel', 1.15], ['jbox', 1.6]], req: [['panel', 1], ['jbox', 1]] },
  commspares: { name: 'Radio and battery spares', base: 'radiac', fill: 0.85, w: { rack: 3, radio: 1, boxes: 1, chest: 1 }, goods: ['meter', 'circuit', 'torch', 'binoculars', 'cardboard', 'radio', 'circuit', 'meter', 'cardboard', 'searchlight'], must: ['rack', 'rack', 'radio'], req: [['rack', 2], ['radio', 1], ['meter|circuit', 2]] },
  furniture: { name: 'Spare furniture store', base: 'store', store: true, w: { desk: 1.2, cabinet: 1.5, filing: 1.5, bed: 1, bookshelf: 1, chair: 1.5, stool: 1, boxes: 0.6 }, goods: ['cardboard'], must: ['desk', 'cabinet', 'filing', 'bed', 'desk', 'chair', 'chair', 'bookshelf'], req: [['desk', 1], ['cabinet', 1], ['filing', 1], ['bed', 1]] },
  filterstore: { name: 'Filter cartridge store', base: 'store', w: { wcrate: 3, mcrate: 2, rack: 2, crateA: 1 }, goods: ['cardboard', 'pcrate', 'cardboard'], must: ['wcrate', 'wcrate', 'rack'], req: [['wcrate|mcrate', 3], ['rack', 1]] },
  decon: { name: 'Decontamination supply store', base: 'store', w: { rack: 3, tub: 1, boots: 1, drumsP: 1 }, goods: ['bleach', 'cleaner5', 'medbox', 'gallon', 'boots', 'cardboard'], must: ['rack', 'tub', 'boots'], wall: [['gasmask', 1.4]], req: [['rack', 1], ['tub', 1], ['boots', 1], ['gasmask', 1]] },
  lampstore: { name: 'Lamp and tube store', base: 'store', w: { rack: 4, boxes: 2, ladder: 0.6 }, goods: ['cardboard', 'cardboard', 'torch', 'pipelamp', 'searchlight', 'circuit', 'tape'], must: ['rack', 'rack', 'ladder'], req: [['rack', 2], ['ladder', 1], ['pipelamp|searchlight|torch', 2]] },
  general: { name: 'General stores', base: 'store', w: null, goods: null, must: ['rack', 'rack', 'boxes'], req: [['rack', 2], ['cardboard', 3]] },
  plantparts: { name: 'Plant spare parts store', base: 'bigstore', w: { rack: 3, chest: 1, crateA: 2, drums: 1, compressor: 0.4, scart: 1 }, goods: ['toolbox', 'pcrate', 'cardboard', 'oilcan', 'drainc', 'awrench', 'circuit'], must: ['rack', 'crateA', 'scart'], req: [['rack', 2], ['crateA', 1], ['scart', 1]] },
  bulk: { name: 'Bulk store (palletised)', base: 'bigstore', w: null, goods: null, must: ['rack', 'rack', 'rack', 'crateA', 'boxes', 'handtruck'], req: [['rack', 3], ['crateA', 1], ['handtruck', 1]] },
  morguestore: { name: 'Morgue ancillary store', base: 'store', w: { rack: 3, cabinet: 1.5, drumsP: 0.5, wheelchair: 0.5, boxes: 1 }, goods: ['medbox', 'medbox', 'gallon', 'bleach', 'cardboard', 'medtape'], must: ['rack', 'cabinet'], req: [['rack', 1], ['cabinet', 1], ['medbox', 2]] },
  archive: { name: 'Archive box store', base: 'records', w: { filing: 3, rack: 2, boxes: 2 }, goods: null, must: ['filing', 'filing', 'rack'], req: [['filing', 2], ['rack', 1], ['cardboard', 3]] },
  paperarchive: { name: 'Sprinkled paper archive', base: 'bigstore', w: { rack: 4, boxes: 4, filing: 1 }, goods: ['cardboard', 'cardboard', 'binder', 'cardboard', 'notepads'], must: ['rack', 'rack', 'boxes'], req: [['rack', 2], ['cardboard', 6]] },
  textiles: { name: 'Sprinkled textile store', base: 'bigstore', w: { rack: 3, boxes: 3, pcrates: 2 }, goods: ['cardboard', 'cardboard', 'pcrate', 'suitcase', 'boots'], must: ['rack', 'rack', 'boxes', 'pcrates'], req: [['rack', 2], ['cardboard', 4], ['pcrate', 1]] },
  bigsprinkled: { name: 'Sprinkled general storage', base: 'bigstore', w: null, goods: null, must: ['rack', 'rack', 'rack', 'boxes', 'handtruck'], req: [['rack', 4], ['cardboard', 6], ['handtruck', 1]] },
  // named rooms keep their profiles; their inventories name what a real one needs, incl. kinds the library lacks
  hotbunk: { name: 'Hot-bunk dormitory', req: [['bunk', 3], ['locker', 2]] },
  saferoom: { name: 'Saferoom', base: 'saferoom', fill: 0.8, goods: ['gallon', 'gallon', 'medbox', 'fcan2', 'fcan3', 'torch', 'cardboard', 'mthermos', 'medtape', 'fcan4'], must: ['bed', 'bed', 'rack', 'rack'], req: [['bed|bunk', 2], ['rack', 1], ['gasmask', 1], ['gallon', 2]] },
  safestore: { name: 'Saferoom store', req: [['rack', 2], ['gallon', 2]] },
  workshop: { name: 'Construction engineers workshop', req: [['bench|desk', 1], ['vice', 1], ['chest', 1], ['drillpress', 1], ['panel', 1]] },
  radiac: { name: 'Radiac instrument maintenance', req: [['radio', 1], ['instrument|meter', 2], ['filing', 1], ['clock', 1]] },
  daytank: { name: 'Diesel day tank room', base: 'plant', w: { drums: 1, jbox: 0.4, toolcart: 0.3 }, goods: null, must: ['tankC', 'drums'], wall: [['panel', 1.2]], req: [['tankC|tankD', 1], ['drum|drumR', 1], ['panel', 1]] },
  firetank: { name: 'Fire water tank room', base: 'plant', w: { jbox: 0.5, bin: 0.2 }, goods: null, must: ['tankA', 'tankB', 'cpump'], wall: [['panel', 1.2]], req: [['tankA|tankB', 1], ['cpump', 1], ['panel', 1]] },
  fuel: { name: 'Diesel fuel storage', base: 'plant', w: { drums: 1, mjerry: 1, jerry: 0.5 }, goods: null, must: ['tankD', 'drums', 'mjerry', 'tankC'], wall: [['panel', 1.2]], req: [['tankC|tankD', 1], ['drum|drumR', 1], ['jerry|mjerry', 1]] },
  machine: { name: 'Main machine room (generators)', builtin: ['genset_big'], req: [['genset_big', 2], ['toolcart', 1], ['panel', 1], ['drum|drumR', 2]] },
  filter: { name: 'Air filter room', req: [['ahu', 2], ['panel', 1]] },
  weapons: { name: 'Weapons store', req: [['locker', 2], ['wcrate|mcrate', 2]] },
  stofficeA: { name: 'Storage office', req: [['desk', 1], ['chair', 1], ['filing', 1], ['clock', 1]] },
  records: { name: 'Records vault', req: [['filing', 4], ['rack', 2], ['bookshelf', 1]] },
  morgue: { name: 'Refrigerated stores / morgue', must: ['morgue'], req: [['bed', 2], ['cabinet', 1], ['morgue', 1]] },
  liftmotor: { name: 'Elevator motor room', req: [['lift_motor', 1], ['panel', 1]] },
  vault: { name: 'Bank of Canada vault', req: [['bunkerdoor', 1], ['mcrate|wcrate', 4], ['rack', 2]] },
};
// room name (+ '#n' for the n-th of a repeated name, plan order) -> { p: purpose, status, notes }
export const ROOMS100 = {
  '107B': { p: 'uniform', status: 'TESTING' }, '107C': { p: 'janitor', status: 'TESTING' }, '107A': { p: 'linen', status: 'TESTING' }, '117A': { p: 'medsupply', status: 'TESTING' }, '127A': { p: 'rations', status: 'TESTING' }, '127B': { p: 'waterchem', status: 'TESTING' },
  '137A': { p: 'elecspares', status: 'TESTING' }, '137B': { p: 'plumbspares', status: 'TESTING' }, '147A': { p: 'stationery', status: 'TESTING' }, 'Hot-bunk 147B': { p: 'hotbunk', status: 'TESTING' }, '157A Food store': { p: 'dryfood', status: 'TESTING' },
  '157B Food store': { p: 'rations', status: 'TESTING' }, '167A': { p: 'paintlube', status: 'TESTING' }, '167B': { p: 'toolcrib', status: 'TESTING' }, '166E': { p: 'riser', status: 'TESTING' }, '106A': { p: 'commspares', status: 'TESTING' }, '105A': { p: 'furniture', status: 'TESTING' },
  'Saferoom 116A': { p: 'saferoom', status: 'TESTING' }, 'Saferoom store 126B': { p: 'safestore' }, '136A': { p: 'filterstore' }, 'CE workshop 136B': { p: 'workshop' }, '146A': { p: 'decon' },
  '146B': { p: 'lampstore' }, '166A': { p: 'general' }, 'Radiac maintenance': { p: 'radiac' }, 'Day tank': { p: 'daytank' }, 'Fire tank 2': { p: 'firetank' },
  'Fire tank 1': { p: 'firetank' }, 'Diesel fuel storage': { p: 'fuel' }, 'Main machine room': { p: 'machine' }, 'Main machine room#2': { p: 'machine' },
  'Main machine room#3': { p: 'machine' }, 'Main machine room#4': { p: 'machine' }, 'Filter room': { p: 'filter' }, 'Weapons store': { p: 'weapons' },
  'Sprinkled storage': { p: 'paperarchive' }, 'Sprinkled storage#2': { p: 'textiles' }, 'Sprinkled storage#3': { p: 'bigsprinkled' }, 'Storage office 138': { p: 'stofficeA' },
  'Storage office 154': { p: 'stofficeA' }, 'Store 133A': { p: 'plantparts' }, 'Records vault': { p: 'records' }, 'Store 152A': { p: 'bulk' },
  'Refrigerated stores / morgue 161': { p: 'morgue' }, 'Elevator motor room': { p: 'liftmotor' }, '161B': { p: 'morguestore' }, '131A': { p: 'archive' }, 'Bank of Canada vault': { p: 'vault' },
};
// spec for a room by its name and its occurrence on the level (0-based)
export function roomSpec(name, nth = 0) { const s = ROOMS100[nth ? `${name}#${nth + 1}` : name]; return s ? { ...s, P: PURPOSES[s.p] } : null; }
