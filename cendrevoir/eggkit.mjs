// Cendrevoir: a hen's egg, 57 x 43 mm: profile, shell colours and its model for the bag and the hand (goods.mjs); eggs.mjs lays them.
export const PRO = [[0.001, 0], [0.0085, 0.0014], [0.0155, 0.0062], [0.0204, 0.0142], [0.0217, 0.0235], [0.0199, 0.0345], [0.0154, 0.0445], [0.0088, 0.0525], [0.0032, 0.0564], [0.0008, 0.057]];
export const SHELL = ['#c79a74', '#d8b594', '#b98560', '#e3cdb2'];
export function egg(b) { const c = SHELL[Math.floor(b.R(3) * SHELL.length) % SHELL.length]; b.lathe(PRO, 12, { col: c }); }
