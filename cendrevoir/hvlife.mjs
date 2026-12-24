// Cendrevoir: what of Haut-Val needs the running game: the church's coloured light (stained.mjs once more, on Saint-Urbain's own
// materials), the front of the tiny school that is also the mairie annexe, and the colliders of the vineyard's work by season.
import { makeStainedLight } from './stained.mjs';
import { makeFront } from './mairie.mjs';
import { HOUSES, STREET } from './upplan.mjs';
import { working } from './hvplan.mjs';
import { lampAt } from './homelight.mjs';

const SCHOOL = { id: HOUSES[3].id, base: STREET.y, plaque: 'ÉCOLE · MAIRIE', plaqueW: 2.1, plaqueY: 3.0, out: 0.3 + 0.16, flags: ['fr', 'eu'],
  board: { title: 'HAUT-VAL · ANNEXE', col: '#1f3b7a', sheets: [[8, 30, 66, 74, 'Ban des vendanges', 10], [84, 28, 68, 54, 'Classe unique', 6, '#eaf4e2'], [84, 90, 68, 48, 'Car scolaire 8 h 05', 4, '#fbf1d4'], [8, 114, 66, 72, 'Conseil du 9 oct.', 9], [84, 146, 68, 44, 'Bourse aux noix', 4, '#fdeede']] } };
export const makeVillageSchool = (THREE, scene, T, uW) => makeFront(THREE, scene, { houseDoors: T.village.fronts }, uW, SCHOOL);
const boxOf = r => { const [a, b, c, d] = r.flat(); return [(a + c) / 2, (b + d) / 2, Math.abs(c - a) / 2, Math.abs(d - b) / 2]; };
export function makeHautVal(THREE, scene, { M, T, SHOPLIT, TILE, cols, day, sun, pos }) {
  const I = T.village.interiors.find(i => i.id === 'hv-eglise'), m = { i_stain: M.i_stain }; for (const L of SHOPLIT) if (L.id === 'hv-eglise') m[L.mat] = L.m;
  const stain = makeStainedLight(THREE, m, I, day, sun, TILE);
  // the Klipfels' evening: warm lamps from dusk until they go up; in the chai the bulbs burn only while somebody is in there
  const rooms = ['hv-klipfel', 'hv-chai'].map(id => { const i = T.village.interiors.find(q => q.id === id); return { id, c: i.rect ?? null, y: i.floor, m: SHOPLIT.filter(l => l.id === id).map(l => l.m), k: 1 }; });
  const inside = (R, p) => p.y > R.y - 5 && p.y < R.y + 7 && Math.abs(p.x - R.x) < R.hw && Math.abs(p.z - R.z) < R.hd;
  for (const R of rooms) { const [x, z, hw, hd] = boxOf(R.c); Object.assign(R, { x, z, hw, hd }); }
  function lamps() { const D = day(), n = D.night(), t = D.D.min, p = pos(); if (n <= 0) return; for (const R of rooms) { const inn = inside(R, p), l = inn ? 0 : R.id === 'hv-klipfel' ? lampAt(R.id, n, t) : 0;
    const w = l * n, d = inn ? 1 : 1 - 0.88 * n * (1 - l); for (const m of R.m) { const c = m.color; c.r *= d * (1 + 0.95 * w); c.g *= d * (1 + 0.42 * w); c.b *= d * (1 - 0.08 * w); } } }
  return { stain, update: () => { stain.update(); lamps(); },
    season: sd => { for (const [k, c] of cols) c.setEnabled(working(k, sd)); } };
}
