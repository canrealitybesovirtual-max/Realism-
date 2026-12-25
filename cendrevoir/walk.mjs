// Walk tests in Node: the same Rapier character controller and colliders as the game, scripted routes.
// node walk.mjs  -> one line per route; exit 1 if a route does not arrive.
import * as THREE from '../cqc/vendor/three/build/three.module.js';
import RAPIER from '../cqc/vendor/rapier/rapier.es.js';
import * as P from './plan.mjs';
import { buildTown } from './build.mjs';
import { leatX } from './moulinplan.mjs';

export async function makeWalker() {
  await RAPIER.init();
  const T = buildTown(THREE), world = new RAPIER.World({ x: 0, y: -9.81, z: 0 }), ground = world.createRigidBody(RAPIER.RigidBodyDesc.fixed()), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), ups = [];
  for (const c of T.colliders) {
    let d;
    if (c.t === 'box') { q.setFromAxisAngle(up, c.yaw || 0); d = RAPIER.ColliderDesc.cuboid(Math.max(c.h[0], 0.005), Math.max(c.h[1], 0.005), Math.max(c.h[2], 0.005)).setTranslation(...c.c).setRotation({ x: q.x, y: q.y, z: q.z, w: q.w }); }
    else if (c.t === 'cyl') d = RAPIER.ColliderDesc.cylinder(c.hh, c.r).setTranslation(...c.c);
    else d = RAPIER.ColliderDesc.trimesh(c.v, c.i);
    const col = world.createCollider(d, ground); col.userData = c.tag; if (c.up) ups.push([c.up, col]);
  }
  const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased());
  const pcol = world.createCollider(RAPIER.ColliderDesc.capsule(0.55, 0.28).setTranslation(0, 0.84, 0), body);
  const kcc = world.createCharacterController(0.02);
  kcc.setUp({ x: 0, y: 1, z: 0 }); kcc.enableAutostep(0.3, 0.15, true); kcc.enableSnapToGround(0.35);
  kcc.setMaxSlopeClimbAngle(47 * Math.PI / 180); kcc.setMinSlopeSlideAngle(50 * Math.PI / 180); kcc.setSlideEnabled(true);
  const pos = new THREE.Vector3(); let vy = 0;
  const W = {
    T, world, kcc, pcol, pos, ground, ups,
    at(x, z, y = null) { pos.set(x, y ?? P.terrainY(x, z) + 0.25, z); vy = 0; body.setTranslation(pos, true); body.setNextKinematicTranslation(pos); world.step(); for (let i = 0; i < 20; i++) W.step(0, 0); },
    step(dx, dz, dt = 1 / 60, speed = 1.4) {
      const l = Math.hypot(dx, dz) || 1, d = { x: dx / l * speed * dt * (dx || dz ? 1 : 0), y: 0, z: dz / l * speed * dt * (dx || dz ? 1 : 0) };
      vy = Math.max(vy - 9.81 * dt, -20); d.y = vy * dt;
      kcc.computeColliderMovement(pcol, d);
      const mv = kcc.computedMovement(); if (kcc.computedGrounded()) vy = 0;
      pos.x += mv.x; pos.y += mv.y; pos.z += mv.z; body.setTranslation(pos, true); world.propagateModifiedBodyPositionsToColliders();   // the town is static: only the walker moves, no need to step the whole world
    },
    // walk toward (x, z) for up to `sec` seconds; returns true when within 0.4 m (horizontal)
    go(x, z, sec = 60, speed = 1.4) { for (let t = 0; t < sec; t += 1 / 60) { const dx = x - pos.x, dz = z - pos.z; if (Math.hypot(dx, dz) < 0.4) return true; W.step(dx, dz, 1 / 60, speed); } return false; },
    blockers() { const out = []; for (let i = 0; i < kcc.numComputedCollisions(); i++) { const c = kcc.computedCollision(i); out.push(c.collider?.userData); } return out; },
  };
  return W;
}

// routes: [name, start [x, z, y?], waypoints [[x, z], ...], expected final y range]
export const ROUTES = (() => {
  const st = id => P.STAIRS.find(s => s.id === id), run = P.stairRun();
  const down = (s) => [[s.xs - 0.65, s.side * 9.6], [s.xs - 0.65, s.side * 8.0], [s.xs + 0.3, s.side * 7.95], [s.xs + run + 0.8, s.side * 7.95], [s.xs + run + 0.8, s.side * 6.2]];
  const leg = pts => pts.slice(1).flatMap(([x, z], i) => { const [a, b] = pts[i], n = Math.ceil(Math.hypot(x - a, z - b) / 30); return Array.from({ length: n }, (_, k) => [a + (x - a) * (k + 1) / n, b + (z - b) * (k + 1) / n]); });   // long ways in 30 m steps
  return [
    ...P.STAIRS.map(s => [`wharf stair ${s.id} down`, [s.xs - 0.65, s.side * 11], down(s), [-3.25, -3.1]]),
    ['wharf under the Pont-Neuf (north)', [14, -6.2, -3.0], [[-14, -6.2]], [-3.25, -3.1]],
    ['wharf under the Pont du Moulin (south)', [-64, 6.2, -3.0], [[-92, 6.2]], [-3.25, -3.1]],
    ['out of the Porte du Moulin and round the wall to the mill, over the planks to the flour counter', [-78, 101], [[-78, 114], [-90, 116], [-126, 116], [-135.8, 106], [-136, 80], [-136, 50], [-136, 28], [-139.5, 25.2], [-142.6, 24.4], [-149, 24.4], [-153.6, 22.6], [-153.6, 20.6], [-153.6, 18.4], [-153.4, 17.3], [-151.3, 17.3]], [0.1, 0.16]],
    ["up the mill's stair to the stones and back down", [-153.6, 18.4, 0.3], [[-153.8, 13], [-154.3, 11.4], [-155.45, 11.2], [-155.45, 13], [-155.45, 15.9], [-153.8, 16], [-151.2, 14], [-151, 11.4], [-153.8, 13], [-153.8, 16], [-155.45, 15.9], [-155.45, 11.2], [-154.3, 11.4]], [0.1, 0.16]],
    ["down the mill's stair to the pit wheel", [-153.6, 18.4, 0.3], [[-153.8, 16.2], [-155.45, 16.3], [-155.45, 14], [-155.45, 11.2], [-153.5, 11], [-151.3, 14]], [-2.9, -2.8]],
    ["up the leat's dyke to the weir", [-142.6, 27, 0.4], [40, 80, 120, 160, 175, 200, 230, 255, 284].map(z => [leatX(z) + 2.3, z]), [1.8, 2.7]],
    ['the farm: up the lane, past the honesty table, through the yard into the barn', [82, 181.5], [[98, 182.4], [118, 181], [129.4, 178], [134, 179.2], [140, 179.4], [150, 182.4], [154, 179.6], [156, 173.2], [161.5, 173.2], [165, 175]], [3.75, 3.9]],
    ["the farm: round the hen house to the hens' nest boxes", [150.6, 193], [[152.4, 193.4], [154.4, 193.2], [154.7, 195.5]], [3.7, 3.85]],
    ['the farm: up the barn stair into the hay loft', [161.5, 173.2, 3.9], [[161.4, 174.6], [159.6, 174.9], [159.6, 180.2], [159.9, 181.9], [163, 186.2], [165.4, 186.2]], [6.7, 6.85]],
    ["the farm: through the stable behind the cows, out into the meadow and across it", [150, 186], [[156, 187], [157.7, 188.2], [157.7, 189.4], [160, 189.4], [168, 189.4], [173, 189.4], [186, 176], [215, 160]], [2, 6]],
    ['the farm: round the yard, the well, the cart shed, the hen house', [146, 183], [[146, 176], [149.4, 174.8], [153.6, 175], [153.6, 178.4], [153, 184], [147, 189.8], [140, 190], [138, 192.2], [140, 190], [146.6, 190], [150.3, 189.9], [150.6, 193]], [3.7, 3.8]],
    ['from the wine road into the oratory of the vine and out again', [-70, -291.2, 0.6], [[-86, -290.6], [-86, -286.6], [-86, -290.8], [-104, -291.2]], [0.4, 0.75]],
    ['the towpath over the mill race', [-135, 6.9, -3], [[-160, 6.9]], [-3.25, -3.0]],
    ['wharf stair back up', [P.STAIRS[0].xs + run + 0.8, -6.2, -3.0], [[P.STAIRS[0].xs + run + 0.8, -7.95], [P.STAIRS[0].xs + 0.3, -7.95], [P.STAIRS[0].xs - 0.65, -8.0], [P.STAIRS[0].xs - 0.65, -11]], [-0.05, 0.2]],
    ['Pont-Neuf crossing', [0, -12], [[0, 12]], [-0.05, 0.2]],
    ['Pont des Tanneurs crossing', [78, 12], [[78, -12]], [-0.05, 0.2]],
    ['lock footbridge (upper gate)', [P.CANAL.lock.x0, -10], [[P.CANAL.lock.x0, 10]], [-0.05, 0.2]],
    ['Belvedere stair to the terrace', [0, -45], [[0, -80], [0, -112]], [P.PARK.top - 0.1, P.PARK.top + 0.2]],
    ['Belvedere grassy ramp from Cotswold Lane', [-44, -83], [[-44, -100], [-40, -113], [-5, -114]], [P.PARK.top - 0.3, P.PARK.top + 0.2]],
    ['Cotswold Lane to the church square', [-78, -24], P.WAYS.find(w => w.id === 'cotswold-lane').pts.slice(1).map(([x, z]) => [x, z]), [-0.05, 0.6]],
    ['through the rain puddles from the cafe to the market', [-9, -52], [[0, -51.5], [20, -50], [40, -50], [58, -46]], [-0.05, 0.6]],
    ['down the flagged walk, behind the benches of Place du Marche and up the bandstand', [78, -37], [[78, -44], [73, -43], [58, -43], [47, -43.2], [36, -54.5], [2, -54.5], [1, -73.9], [-3, -74], [-8, -74]], [0.95, 1.1]],
    ['past the lit fir and between the chalets', [2, -64], [[7, -68], [12, -66.5], [14, -60], [30, -51], [52, -54.5], [66, -54.5], [82, -54.5]], [-0.05, 0.6]],
    ['across the parvis into the west portal', [0, -40], [[20, -70], [34.6, -88], [36.5, -88]], [-0.05, 0.6]],
    // the portal's leaves are moving bodies in the game (open here): through the tower hall, up the nave, up the choir steps
    ['through the west portal, up the nave to the choir', [34.6, -88], [[36.5, -88], [40, -88.5], [46, -89], [60, -89], [67, -89], [70, -89], [78, -89]], [0.25, 0.6]],
    // in at the stair turret's foot (west), up all 203 steps round the newel, out through the parapet gap and round the gallery's corner
    (() => { const S = P.turretStair(); return ['up the stair turret onto the tower gallery', [30, S.z], [[S.x - S.ao - 1.0, S.z], [S.x - 1.0, S.z], ...S.steps.map(st => [S.x + Math.cos(st.a) * 0.82, S.z + Math.sin(st.a) * 0.82]),
      [S.x, S.z + 0.9], [S.x, S.z + 2.3], [S.x - 3, S.z + 2.4], [36.9, S.z + 2.5], [36.8, -92], [36.75, -89]], [S.towerTop - 0.1, S.towerTop + 0.3]]; })(),
    ['into the mairie past the wedding benches to the council table', [101.5, -44.51], [[104.6, -44.51], [106.2, -44.6], [107.8, -46.2], [109.5, -46.6]], [0.05, 0.6]],
    ['into the school along the windows to the teacher\'s platform', [-49.07, 74.5], [[-49.07, 71.6], [-47.0, 71.0], [-41.0, 70.9], [-40.2, 69.8]], [0.05, 0.6]],
    ['into the Kieffers\' stube onto the rug', [-80.2, 41.56], [[-82.8, 41.56], [-84.75, 41.5], [-84.75, 39.6], [-85.4, 38.6]], [0.05, 0.6]],
    ['into Rose Cottage past the table toward the fire', [-70.06, -59.48], [[-67.23, -58.20], [-66.5, -57.3], [-67.6, -55.72], [-68.03, -54.27]], [0.05, 0.6]],
    ['round the church by the churchyard lane', [30, -40], [[30, -75], [30, -107], [64, -107], [98, -107], [98, -75], [98, -50]], [-0.05, 0.3]],
    ['into Old Well Court', [-75, -58], [[-95, -56]], [-0.05, 0.2]],
    ['through the vaulted passage to the fountain', [0, -48], [[-38, -48]], [-0.05, 0.2]],
    ['round Cour Ouest: past the bicycle shelter and the raised beds', [-24, 52], [[-37, 53], [-37, 48], [-41.5, 40], [-34, 40], [-24, 40]], [-0.05, 0.2]],
    ['round Cour Est: past the pump, over the hopscotch, past the beds', [24, 52], [[24, 44], [28, 40], [37.2, 41], [40.6, 45], [40, 55]], [-0.05, 0.2]],
    ['up the villa path to the museum steps', [0, 80], [[0, 87.4]], [-0.05, 0.4]],
    ['porte-cochere into Cour Ouest', [0, 52], [[-32, 52]], [-0.05, 0.2]],
    ['avenue through the villa gate to its door', [0, 30], [[0, 84], [0, 87.8]], [-0.05, 0.2]],
    ['south wharf past the wine cellar barrels', [18, 6.2, -3.0], [[42, 6.2]], [-3.25, -3.1]],
    ['north wharf past the rowboat hire', [-18, -6.2, -3.0], [[-42, -6.2]], [-3.25, -3.1]],
    ['along the cafe terrace', [-10.5, -64], [[-10.5, -47]], [-0.05, 0.2]],
    ['kerb up onto the quay pavement', [-40, -14], [[-40, -19.5]], [0.08, 0.2]],
    // the street furniture (street-plan.mjs): every bollard row lets you through between two posts, the pavements past signs and hydrants stay open
    ['between the bollards onto the Pont du Moulin', [-78.7, 15], [[-78, 11], [-78, 7.5], [-78, 0]], [0.1, 0.45]],
    ['between the bollards onto the Pont-Neuf, off the middle', [2.8, 15], [[2.8, 11], [2.8, 7.5], [2.8, 0]], [0.1, 0.45]],
    ['between the bollards onto the Pont des Tanneurs', [76.6, 15], [[76.6, 11], [76.6, 7.5]], [-0.05, 0.45]],
    ['between the bollards to the Porte du Moulin', [-78, 78], [[-78, 84.5], [-78, 88.6]], [-0.05, 0.2]],
    ['pavement past the sign to the Porte de l\'Ecluse', [81.3, 78.5], [[81.35, 84], [81.35, 88]], [0.08, 0.2]],
    ['up Rue du Four between its bollards to the square', [34.4, -14], [[34.4, -20], [34.4, -24.5], [33, -34], [33, -40]], [-0.05, 0.2]],
    ['up Cotswold Lane between its bollards', [-76.6, -14], [[-76.6, -20], [-76.6, -25], [-78, -36]], [-0.05, 0.2]],
    ['through the Porche Est past its bollards and corner guards', [0, 53], [[6.5, 52], [12, 52], [24, 52]], [-0.05, 0.2]],
    ['Quai Nord pavement behind the fire hydrant', [43, -19.4], [[61, -19.4]], [0.08, 0.2]],
    ['Quai Nord pavement past the bicycle under the window', [-88, -19.55], [[-81, -19.55]], [0.08, 0.2]],
    ['along the quay parapet past the racing bicycle', [-60, -10.15], [[-50, -10.15]], [-0.05, 0.1]],
    ['round the bicycle chained at the head of the lock', [98.3, 11], [[97.7, 7], [98.3, 4]], [-0.05, 0.1]],
    ['Rue du Moulin pavement past the mountain bike', [-80.6, 36], [[-80.6, 43]], [-0.05, 0.2]],
    ['Rue de l\'Ecluse past the rusty bicycle', [80.6, 31], [[80.6, 36]], [-0.05, 0.2]],
    ['Quai Sud pavement behind the direction signs', [-86, 19.2], [[-82.4, 19.2], [-78, 19.2]], [-0.05, 0.2]],
    // through the cafe's door (the leaf is a moving body in the game: open here) to the counter, round the tables
    ['into Cafe Le Petrin to the counter', [-12, -55.5], [[-15.6, -55.5], [-17.2, -55.5], [-19.5, -55.0], [-26.2, -55.0], [-26.2, -53.0]], [0.28, 0.36]],
    ['behind the cafe counter', [-17.5, -55.5], [[-24.5, -55], [-26.5, -55], [-26.5, -51.0], [-28.3, -51.0], [-28.3, -56]], [0.28, 0.36]],
    ['into Boulangerie Moreau to the counter', [-23, -18.6], [[-23, -21.3], [-23, -23.3], [-25.6, -24.0]], [0.05, 0.6]],
    ['into the fleuriste to the work table', [-13.5, -71], [[-16.3, -71], [-18.5, -71], [-20.3, -70.4]], [0.05, 0.6]],
    ['into the pharmacie to the counter', [-29.4, 20.3], [[-30, 21.3], [-30, 23.2], [-26.2, 25.4], [-24.7, 26.6]], [0.05, 0.6]],
    ['into the epicerie to the cheese counter', [-76.4, 48.2], [[-73.7, 48.2], [-72.0, 48.0], [-70.2, 46.8], [-69.8, 45.8]], [0.05, 0.6]],
    ['into the Hotel du Val to the desk', [12.35, -19.0], [[12.35, -22.0], [9.4, -22.6], [9.0, -24.2], [7.6, -24.5]], [0.05, 0.6]],
    ['into the Caisse du Val to the grille', [-6.13, -19.0], [[-6.13, -22.0], [-8.0, -23.0], [-10.7, -23.7]], [0.05, 0.6]],
    ['round the newspaper kiosk on the square', [7.4, -47.6], [[9.6, -46.6], [9.6, -43.8], [7.4, -42.9], [5.2, -43.8], [5.2, -46.8], [7.4, -47.6]], [-0.1, 0.4]],
    ['into La Poste to the guichet', [-13.6, -39.5], [[-16.3, -39.5], [-18.0, -39.5], [-20.7, -39.0]], [0.05, 0.6]],
    ['into the Brasserie du Quai to the bar', [34, 18.8], [[34, 21.3], [35.6, 22.3], [35.6, 30.2], [37.5, 31.0]], [0.05, 0.6]],
    ['into the bibliotheque to the desk and the tables', [-4.6, 43], [[-7.3, 43], [-8.4, 43.4], [-8.9, 46.6], [-9.0, 44.0], [-9.6, 42.5]], [0.05, 0.6]],
    ['into your house, down the hall and through your own door to the kitchen', [-42.12, -18.5], [[-42.12, -20.5], [-42.3, -23.0], [-42.4, -26.2], [-40.5, -26.2], [-38.6, -26.6], [-37.6, -28.2]], [0.05, 0.6]],
    ['down the hall past your door to the stair', [-42.12, -18.5], [[-42.12, -20.5], [-42.3, -23.0], [-42.2, -28.9]], [0.05, 0.6]],
    // out of the town and round it: both land gates, the postern and the allotments, all four towpaths, the stile into the orchard
    ['out by the Porte du Moulin down the Colmar road to the brook', [-78, 70], leg([[-78, 70], [-78, 140], [-80, 220], [-95, 288.5]]), [0.2, 3.5]],
    ['in by the Porte de l\'Ecluse from the Sainte-Odile road', [84, 232], leg([[84, 232], [78, 140], [78, 80]]), [-0.1, 0.4]],
    ['by the postern through the allotments to the wayside cross', [69.4, -118], leg([[69.4, -118], [69.4, -140], [70.5, -155], [71, -161.5], [0, -161.5], [66, -161.5], [73, -161.5], [80, -155], [98, -210], [112, -262], [115, -280]]), [-0.3, 2.5]],
    ...[[-1, -1], [-1, 1], [1, -1], [1, 1]].map(([a, b]) => [`out along the towpath ${a < 0 ? 'west' : 'east'}, ${b < 0 ? 'north' : 'south'} bank, and up to the track`, a < 0 ? [-108, b * 6.45, -3.0] : [108, b * 6.45, 0.2], leg([[a * 108, b * 6.45], [a * 124, b * 6.5], [a * 170, b * 6.9], [a * 143, b * 6.9], ...(a < 0 ? [[-137, b * 15], [-136, b * 24]] : [[137, b * 14], [136, b * 24]]), [a * 136, b * 80]]), [-0.4, 0.6]]),
    ['over the stile into the orchard and the hay shelter', [-80, 170], leg([[-80, 170], [-110, 172], [-137, 170.2], [-142, 170], [-172, 172], [-204, 184.6]]), [0.1, 1.2]],
    ['round the walls on the outer track', [-136, 24], leg([[-136, 24], [-136, 109], [-129, 116], [-78, 116], [78, 116], [129, 116], [136, 109], [136, 24]]), [-0.4, 0.6]],
    ['into your flat to the bread board on the worktop', [-42.12, -18.5], [[-42.12, -20.5], [-42.4, -26.2], [-40.5, -26.2], [-38.6, -26.8], [-37.2, -28.2]], [0.05, 0.6]],
    ['errands along Rue du Moulin, from the note at no. 4 to the doorstep of no. 1', [-78, 41], [[-78, 44.1], [-81.3, 44.1], [-78, 46], [-78, 60.4], [-74.7, 60.4]], [0.05, 0.6]],
    ['into the lock keeper\'s house to his bureau', [106, -18.5], [[106, -21.5], [106, -23.5], [103.3, -24.5], [103.0, -25.3]], [0.05, 0.6]],
    ['from the wharf into the wine cellar to the casks', [30, 6.5, -3.0], [[30, 8.0], [30, 9.8], [29.2, 11.0], [29.2, 16.6]], [-3.25, -3.1]],
    ['from the wharf into the boat hire past the rowboat', [-30, -6.5, -3.0], [[-30, -8.0], [-30, -9.8], [-29.0, -10.8], [-28.7, -14.6]], [-3.25, -3.1]],
    ['through the carriage doors into the workshop to the bench', [101.5, -57.66], [[104.6, -57.6], [106, -57.0], [111.2, -57.0]], [0.05, 0.6]],
    ['up the steps into the museum, through the hall to the model', [0, 85.2], [[0, 87.4], [0, 89.6], [0, 91.6], [-2.4, 93.0], [-3.6, 94.6]], [0.25, 0.6]],
    ['into the salon de the to the cake counter', [-76.44, -42.43], [[-73.8, -41.87], [-71.64, -41.41], [-69.35, -41.12], [-68.5, -41.76]], [0.05, 0.6]],
    ['into the Winstub du Canal round the tables to the bar', [64.45, 18.8], [[64.45, 21.3], [64.45, 23.2], [64.0, 25.0], [61.0, 25.3]], [0.05, 0.6]],
    ['into Le Velours past the armchairs to the bar', [-39.5, 18.8], [[-39.5, 21.3], [-39.5, 23.0], [-37.0, 24.0], [-37.0, 28.4]], [0.05, 0.6]],
    ['into Le Cercle past the billiards to the bar', [4.7, 63], [[7.3, 63], [9.0, 63], [9.5, 66.0], [10.5, 69.4]], [0.05, 0.6]],
    ["into L'Orangerie between the rattan chairs to the counter", [52.46, 77.8], [[52.46, 80.3], [52.46, 82.0], [52.4, 85.5], [54.5, 85.9]], [0.05, 0.6]],
    ['into the Librairie du Pont between the book tables to the counter', [76.3, 57.4], [[73.0, 57.4], [71.6, 57.4], [69.7, 57.4], [69.4, 58.6], [67.8, 58.6]], [0.05, 0.6]],
    ['into the antiques shop past the table case to the bureau', [13, 18.7], [[13, 22], [13, 23.5], [12.9, 25], [12.8, 27.8], [14.5, 28.0]], [0.05, 0.6]],
    ['into the tabac-presse past the magazines to the counter', [-71, -18.7], [[-71, -22], [-71, -23.5], [-71.9, -25.5], [-71.9, -26.7]], [0.05, 0.6]],
    ['into the chocolatier to the praline counter', [92.9, 18.7], [[92.9, 22], [92.9, 23.5], [92.6, 24.6]], [0.05, 0.6]],
    ["into the barber's past the chairs to the till", [-13.7, -65], [[-17, -64.7], [-18.4, -64.7], [-20, -64.6], [-21.6, -63.8]], [0.05, 0.6]],
    ['into the gallery round the bench to the desk', [-76.3, 39.3], [[-73, 39.3], [-71.6, 39.3], [-70, 37.9], [-67.1, 37.9]], [0.05, 0.6]],
    ["into the seed shop past the plants to the counter", [101.7, -64.9], [[105.0, -64.9], [106.4, -64.9], [108.4, -64.9]], [0.05, 0.6]],
    ["into the fishmonger to the fish counter", [101.7, -72.5], [[105.0, -72.5], [106.4, -72.5], [107.6, -72.5]], [0.05, 0.6]],
    ["into the greengrocer between the crates to the counter", [101.7, -119.5], [[105.0, -119.5], [106.4, -119.5], [108.4, -119.5]], [0.05, 0.6]],
    ["into the photo studio to the counter", [-41.4, -52.7], [[-41.4, -56.0], [-41.4, -57.4], [-42.4, -57.6]], [0.05, 0.6]],
    ["into the pottery between the wheels to the counter", [26.6, 77.7], [[26.6, 81.0], [26.6, 82.4], [26.6, 83.8]], [0.05, 0.6]],
    ["into the launderette between the machines", [-17.8, 77.7], [[-17.8, 81.0], [-17.8, 82.4], [-19.1, 83.0], [-19.1, 84.6]], [0.05, 0.6]],
    ["into the cobbler to the counter", [-25.6, 77.7], [[-25.6, 81.0], [-25.6, 82.4], [-25.6, 83.4]], [0.05, 0.6]],
    ["into the haberdasher between the cloth to the counter", [-69.8, 77.7], [[-69.8, 81.0], [-69.8, 82.4], [-69.8, 83.8]], [0.05, 0.6]],
    ["into the bike shop past the work stand to the counter", [79.7, 49.4], [[83.0, 49.4], [84.4, 49.4], [86.0, 50.0], [87.6, 51.0]], [0.05, 0.6]],
    ["into the herbalist past the sacks to the counter", [76.3, 67.1], [[73.0, 67.1], [71.6, 67.1], [69.6, 67.1], [68.2, 67.5]], [0.05, 0.6]],
    ["into the cinema foyer along the red carpet to the ticket counter", [49.6, 74.3], [[49.6, 71.0], [49.6, 69.6], [49.6, 67.0], [49.6, 64.4]], [0.05, 0.6]],
    ["into the toy shop past the shelves to the counter", [4.7, 42.5], [[8.0, 42.5], [9.4, 42.5], [13.0, 42.1], [14.4, 40.5]], [0.05, 0.6]],
    ["into the hardware shop between the gondolas to the counter", [51.0, 18.7], [[51.0, 22.0], [51.0, 23.4], [51.1, 26.2], [51.4, 27.8]], [0.05, 0.6]],
    ["into Le Grand Val between the tables to the maitre d desk", [-4.7, 63.0], [[-8.0, 63.0], [-9.4, 63.0], [-11.3, 63.0], [-14.8, 63.4], [-15.2, 65.0]], [0.05, 0.6]],
    ["into the boutique between the rails to the cash desk", [-13.4, 18.7], [[-13.4, 22.0], [-13.4, 23.4], [-13.4, 26.2], [-12.0, 28.4], [-10.4, 28.6]], [0.05, 0.6]],
    ["into the pizzeria past the tables to the counter", [-52.4, 18.7], [[-52.4, 22.0], [-52.4, 23.4], [-52.0, 26.0], [-50.8, 27.8]], [0.05, 0.6]],
    ["into the Bar du Port past the babyfoot to the zinc", [100.6, 18.7], [[100.6, 22.0], [100.6, 23.4], [101.0, 25.2]], [0.05, 0.6]],
    ["into the watchmaker to the counter", [85.6, 18.7], [[85.6, 22.0], [85.6, 23.4], [85.6, 25.6]], [0.05, 0.6]],
    ["into the optician between the cabinets to the desk", [70.1, 18.7], [[70.1, 22.0], [70.1, 23.4], [70.1, 25.4], [69.7, 26.6]], [0.05, 0.6]],
    ["into the patisserie to the cake counter", [-70.2, 18.7], [[-70.2, 22.0], [-70.2, 23.4], [-70.2, 25.3]], [0.05, 0.6]],
    ["into the glacier between the tables to the ice-cream counter", [-100.3, 18.7], [[-100.3, 22.0], [-100.3, 23.4], [-100.3, 25.4]], [0.05, 0.6]],
    ["into the tourist office past the leaflets to the counter", [17.2, -18.7], [[17.2, -22.0], [17.2, -23.4], [17.2, -25.4], [17.6, -26.1]], [0.05, 0.6]],
    ["into the boucherie to the meat counter", [-32.0, -18.7], [[-32.0, -22.0], [-32.0, -23.4], [-32.0, -24.9]], [0.05, 0.6]],
    ["into the fromagerie to the cheese counter", [-46.7, -18.7], [[-46.7, -22.0], [-46.7, -23.4], [-46.7, -25.4]], [0.05, 0.6]],
    ["into the creperie between the tables to the griddles", [-54.1, -18.7], [[-54.1, -22.0], [-54.1, -23.4], [-54.1, -25.0], [-54.4, -27.2]], [0.05, 0.6]],
    ["up the stair by the villa, the south wall-walk through the Porte du Moulin to the corner tower", [-11.8, 88], [[-11.2, 94.6], [-11.1, 96.85], [-14, 96.85], [-22.6, 96.85], [-22.8, 98.2], [-40, 98.2], [-68, 98.2], [-69.4, 97.3], [-71, 97.1], [-85, 97.1], [-87, 97.2], [-88.4, 98.2], [-114, 98.2], [-116.5, 97.3]], [5.9, 6.1]],
    ["the west wall-walk from the corner tower through the water gate, past the windlass, to the north-west tower", [-116.6, 97, 6.1], [[-118.2, 94.4], [-118.2, 60], [-118.2, 40], [-118.2, 24], [-117.4, 21.6], [-117.2, 12], [-117.0, 5], [-117.0, 0], [-117.0, -5], [-117.2, -12], [-117.4, -21.6], [-118.2, -24], [-118.2, -50], [-118.2, -78], [-118.2, -98], [-118.2, -118]], [5.9, 6.1]],
    ["round the windlass in the west portcullis room", [-117, 4.5, 6.1], [[-113.4, 4.2], [-113.4, -3.6], [-117, -3.6], [-117, 3]], [5.9, 6.1]],
    ["the east wall-walk into the portcullis room over the lock", [118.2, 30, 6.1], [[117.4, 22], [117.2, 12], [117.0, 4], [113.4, 4.2], [113.4, -4]], [5.9, 6.1]],
    ["behind the Villa Jaune and through the Porte de l'Ecluse to the east tower and the lock's gate tower", [11.8, 88], [[11.2, 94.6], [11.1, 96.85], [22.6, 96.85], [22.8, 98.2], [0, 98.2], [30, 98.2], [69, 98.0], [70.8, 97.1], [85, 97.1], [87.6, 97.6], [89, 98.2], [114, 98.2], [116.4, 96.6], [118.1, 94.4], [118.2, 60], [117.4, 21.8]], [5.9, 6.1]],
    ["up the north-west stairs and round the corner tower", [-112, -80], [[-116, -85.5], [-116.85, -86.6], [-116.85, -97.4], [-118.2, -97.6], [-118.2, -118], [-116.6, -120.4], [-114.4, -122.2], [-71, -122.2], [-70.6, -120.9], [-82.5, -120.9]], [-0.1, 0.1]],
    ["along the north wall to the Belvedere's ramp", [-116.6, -120.4, 6.1], [[-114.4, -122.2], [-60, -122.2], [-36, -122.2], [-33.8, -121.6], [-29, -121.5], [-24, -119]], [5.5, 9]],
    ["from the Belvedere down onto the east walk and the stair in the lane", [9.5, -113, 9.2], [[11.6, -121.5], [17.2, -121.5], [19, -122.2], [60, -122.2], [102, -122.2], [60, -122.2], [26.8, -122.2], [26.6, -120.9], [38, -120.8]], [-0.1, 0.3]],
  ];
})();

if (import.meta.url === `file://${process.argv[1]}`) {
  const W = await makeWalker(); let bad = 0;
  const [k, n] = (/^(\d+)\/(\d+)$/.exec(process.argv[2] || '') || [0, 0, 1]).slice(1).map(Number);   // node walk.mjs 0/2: every second route (test.mjs runs the halves side by side)
  const only = process.argv[2] && !/^\d+\/\d+$/.test(process.argv[2]) ? process.argv[2].toLowerCase() : '';   // node walk.mjs cafe: the routes whose name has it
  // every flat and family home on a ground floor: in from the street, along the hall to its door, a good step inside
  { const T = W.T, HR = []; for (const J of P.INTERIORS) { if (!J.isHall) continue; const [ox, oz, nx, nz] = T.interiors.find(q => q.id === J.id).front, dr = T.doors.find(q => q.id === J.door), at = (s, d) => [ox - nz * s - nx * d, oz + nx * s - nz * d], ds = (dr.p[0] - ox) * -nz + (dr.p[1] - oz) * nx, mid = (J.cell.s0 + J.cell.s1) / 2;
      J.doors.filter(q => q.flat).forEach((q, i) => { const sg = q.wall === 'right' ? 1 : -1, s = J.parts[i].s, k = J.cell.s1 - J.cell.s0 < 1.35 ? mid : Math.max(J.cell.s0 + 0.5, Math.min(J.cell.s1 - 0.5, s - sg * 0.6)); HR.push([`home: ${q.flat}`, at(ds, -1.2), [at(ds, 0.9), at(k, 1.9), at(k, q.d), at(s + sg * 0.8, q.d)], [-0.1, 1.2]]); }); }
    if (HR.length < 80) { bad++; console.log('FAIL only', HR.length, 'homes off a hall'); } ROUTES.push(...HR); }
  for (const [name, s, pts, [ylo, yhi]] of ROUTES.filter((r, i) => only ? r[0].toLowerCase().includes(only) : i % n === k)) {
    W.at(s[0], s[1], s[2]);
    let ok = true; for (const [x, z] of pts) if (!W.go(x, z, 40)) { ok = false; break; }
    const y = W.pos.y, good = ok && y >= ylo && y <= yhi;
    if (!good) bad++;
    console.log(`${good ? 'ok  ' : 'FAIL'} ${name.padEnd(46)} end ${W.pos.x.toFixed(1)}, ${y.toFixed(2)}, ${W.pos.z.toFixed(1)}${ok ? '' : ' (stuck: ' + W.blockers().join(', ') + ')'}`);
  }
  console.log(bad ? `WALK FAIL (${bad})` : 'WALK OK');
  process.exitCode = bad ? 1 : 0;
}
