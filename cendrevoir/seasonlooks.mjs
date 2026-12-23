// Cendrevoir: what follows the year, wired in one place (season.mjs has the dates and curves, seasons.mjs tells when a
// day changes, each module draws its own seasons). Every look here is as drawn on 2 October 2026 and changes only away
// from that day.
import { sift, base } from './seasons.mjs';
import { sunShift } from './weather.mjs';
import { makePlanting } from './planting.mjs';
import { makeMarketYear } from './marketyear.mjs';
import { makeLandYear } from './landyear.mjs';
import { makeSpringFlowers } from './springflowers.mjs';
import { wallPosters, morrisPosters } from './posteryear.mjs';
export function wireSeasons(THREE, SEAS, o) {
  const { P, M, tex, scene, CLUT, VIBES, FALL, SHROOMS, GRAVES, REEDS, STORKS, SWANS, NLIFE, WEBS, BUGS, FISH, CROPS, WEEDS, VFOG, DEW, MURM, DRIPS, RUN, FURN } = o, Y = CLUT.year;
  const LAND = makeLandYear(THREE, { scene, M, tex, GRASS: o.GRASS, GRASSOUT: o.GRASSOUT, WEEDS }), PLANT = makePlanting(THREE, { mat: Y.plantMat, canvas: Y.plantCanvas, list: Y.planted, M }), SPRING = makeSpringFlowers(THREE, scene, P, o.GRASS, M.water.userData.u.uTime);
  const MARKET = makeMarketYear(THREE, { MK: CLUT.market, cols: o.stallCols, stalls: P.MARKET, changed: up => { DRIPS.U.uMk.value = up ? 1 : 0; if (RUN.market) RUN.market(up); BUGS.Y.stalls = up; o.dirty(); } });
  const some = (im, k, at = 0) => im && sift(im, k <= 0 ? 0 : k >= 1 ? 1 : (i, h) => (h + at) % 1 < k);
  // the apples swell green through the summer and redden in September
  const ca = FALL.meshOf.crownApple; if (ca) { sift(ca, 1); ca.userData.ripe = base(ca).c.slice(); }
  SEAS.on(S => {
    const A = S.amt, x = S.sd; o.TREEY.set(S); LAND.set(S); VIBES.season(S); PLANT.set(S); SPRING.set(S, sift);
    // under the trees
    const F = FALL.meshOf; some(F.seed, A.seedball); some(F.lime, A.limenut); some(F.conker, A.conker); some(F.husk, A.conker); some(F.acorn, A.acorn); some(F.cup, A.acorn); some(F.apple, A.windfall);
    if (ca) { const g = Math.max(0, Math.min(1, (258 - x) / 45)), C = base(ca).c, R = ca.userData.ripe, gr = [0.3, 0.42, 0.12]; for (let i = 0; i < C.length; i++) C[i] = R[i] + (gr[i % 3] - R[i]) * g; base(ca).packed = true; some(ca, A.apples); }
    for (const m of SHROOMS.meshes) some(m, A.mushroom);
    // the churchyard's chrysanthemums: from late September, on nearly every grave at All Saints', frosted away by the new year
    if (GRAVES) for (const m of GRAVES.mums) sift(m, (i, h) => i < GRAVES.potsNow ? h < A.mum : A.mum > 1 && h < (A.mum - 1) / 1.45);
    some(Y.pumpkins, A.pumpkin); Y.floating.count = Math.round(S.litter <= 1 ? 1300 * S.litter : 1300 + 1050 * (S.litter - 1)); Y.floating.visible = Y.floating.count > 0;
    REEDS.season(S, sift); some(WEBS.im, A.web); for (const m of WEEDS.ims) some(m, A.weed); CROPS?.season(S, S.day); o.PLOTCROPS?.season(S, S.day); o.OUTSIDE?.season(S);
    // creatures
    STORKS.season(S.storks); SWANS.season(S.cygnets); NLIFE.season(A.bat, A.moth); FISH.season(A.frog > 0.3 && A.pad > 0.3); BUGS.Y.wasp = A.wasp; BUGS.Y.butterfly = A.butterfly; MURM.k = A.starling;
    const { a, b } = sunShift(S.day); BUGS.Y.up = Math.max(0, -a) * 0.8; BUGS.Y.down = Math.max(0, b) * 0.8; VFOG.k = S.fog; VFOG.late = a; DEW.k = S.dew; DEW.late = a; DRIPS.leaf = S.leaf.plane;
    o.FACADE.year.value = x; MARKET.set(S); Y.posters.set(wallPosters(Y.posters.base, S)); if (FURN.morris) FURN.morris.set(morrisPosters(FURN.morris.base, S));
  });
  return { LAND, PLANT, MARKET, SPRING, update: (day, min) => MARKET.update(day, min) };
}
