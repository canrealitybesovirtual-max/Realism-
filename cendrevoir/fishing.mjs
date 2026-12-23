// Cendrevoir: fishing in the canal. A telescopic rod (bought at the Quincaillerie, or hired for the day at the Location de
// barques) and the day's permit from the same place. With the rod in hand at the edge of a wharf, beside the lock or in the
// rowboat at rest, E (a click, the trigger, USE) casts to the water you look at: the rod goes back and over, the float
// flies, a ring where it lands. It rides the waves on a slack line; what comes and when follows the hour, the season, the
// weather and the place (angling.mjs). It dips a time or two, then goes under: E at once strikes. Hold E to reel, let go
// when the fish runs: the gauge is the strain of the line. Landed, it hangs at the line's end with its length, weight and
// what the rules say: E keeps it (the Poissonnerie buys fresh fish), Q lets it go. The best of each kind stands in the
// catch book on the back of the permit. Boats, ducks and swans keep clear of the line. No sounds, no hands.
import { FISH, KINDS, waitFor, draw, hooked, fight, mayKeep, closed, note, cleanBook, worth, cm, kgs } from './angling.mjs';
import { specOf } from './goods.mjs';
import { dateOf } from './season.mjs';
import { ANGLER } from './fishkit.mjs';

const ROD = 3.9, BLANK = ROD - 0.07, NR = 18, NS = 6, NL = 18, TAU = Math.PI * 2, clamp = (a, b, x) => Math.max(a, Math.min(b, x)), sm = (a, b, x) => { const t = clamp(0, 1, (x - a) / (b - a)); return t * t * (3 - 2 * t); };
import { WATER } from './watersim.mjs';
export function makeFishing(THREE, o) {
  const { scene, camera, renderer, P, PL, ITEMS, SHOP, BOATS, LOCK, ROW, XR, M, say } = o, C = P.CANAL, xrOn = () => renderer.xr.isPresenting, U = M.water.userData.u, bag = () => SHOP.S.bag, rnd = Math.random, V3 = () => new THREE.Vector3();
  // st: off | out (the rod is out, the float hangs) | cast | wait | nibble | bite | fight | land | show | drop | bag
  const S = { st: 'off', t: 0, next: 0, dips: 0, fish: null, F: null, side: 1, yaw: 0, el: 0.2, bend: 0.03, load: 0.03, at: [0, 0], x0: 0, z0: 0, wander: 0, wv: 0, why: '', card: null, force: null, spot: '', len: 1.1, strike: 0, low: 0, kept: { day: -1 }, over: 0 };
  ANGLER.book = {};
  const on = () => S.st !== 'off', busy = () => S.st === 'fight' || S.st === 'land' || S.st === 'show' || S.st === 'drop' || S.st === 'bag';
  const rod = () => { const it = ITEMS.S.held; return it && specOf(it).rod ? it : null; };
  const yW = x => LOCK.levelAt(x), wave = (x, t) => 0.011 * Math.sin(t * 1.9 + x * 1.3) + 0.007 * Math.sin(t * 3.1 + x * 2.1);

  // ------------------------------------------------ the rod: cork and reel from the goods kit, the blank bent afresh each frame
  const G = new THREE.Group(); G.visible = false; G.userData.goods = 1; scene.add(G);
  const butt = new THREE.Mesh(new THREE.BufferGeometry(), ITEMS.mats.outM.s); butt.matrixAutoUpdate = false; butt.frustumCulled = false; G.add(butt); let made = false;
  const col = new THREE.Color(), bg = new THREE.BufferGeometry(), bp = new Float32Array((NR + 1) * NS * 3), bn = new Float32Array(bp.length), bc = new Float32Array(bp.length); { const ix = []; for (let j = 0; j < NR; j++) for (let i = 0; i < NS; i++) { const a = j * NS + i, b = j * NS + (i + 1) % NS; ix.push(a, b, b + NS, a, b + NS, a + NS); } bg.setIndex(ix); }
  bg.setAttribute('position', new THREE.BufferAttribute(bp, 3).setUsage(THREE.DynamicDrawUsage)); bg.setAttribute('normal', new THREE.BufferAttribute(bn, 3).setUsage(THREE.DynamicDrawUsage)); bg.setAttribute('color', new THREE.BufferAttribute(bc, 3));
  const blank = new THREE.Mesh(bg, new THREE.MeshLambertMaterial({ vertexColors: true })); blank.frustumCulled = false; G.add(blank);
  const guides = new THREE.InstancedMesh(new THREE.TorusGeometry(1, 0.16, 4, 9), new THREE.MeshLambertMaterial({ color: 0x9a9e9c }), 6); guides.frustumCulled = false; guides.instanceMatrix.setUsage(THREE.DynamicDrawUsage); G.add(guides);
  function paint(c) { for (let j = 0; j <= NR; j++) { const w = [3, 6, 9, 12, 15, 18].includes(j) ? 1 : 0; col.set(w ? '#8a7434' : c).multiplyScalar(w ? 1 : 0.9 + 0.2 * (j % 2)); for (let i = 0; i < NS; i++) col.toArray(bc, (j * NS + i) * 3); } bg.attributes.color.needsUpdate = true; }
  // the line: a thread, lit by the day; the float: a cork with a red cap and a long orange tip
  const lp = new Float32Array(NL * 3), lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.BufferAttribute(lp, 3).setUsage(THREE.DynamicDrawUsage)); lg.setAttribute('color', new THREE.BufferAttribute(new Float32Array([...Array(NL)].flatMap((_, i) => [1, 1, 1, i < 7 ? 1 : 1 - 0.82 * ((i - 6) / (NL - 7)) ** 0.7])), 4)); const lineM = new THREE.LineBasicMaterial({ color: 0xb9c0bc, transparent: true, vertexColors: true, opacity: 0.5, depthWrite: false }), line = new THREE.Line(lg, lineM); line.frustumCulled = false; line.renderOrder = 4; G.add(line);
  const fg = (() => { const pts = [[0, -0.075], [0.0022, -0.074], [0.0026, -0.03], [0.0095, -0.026], [0.0165, -0.012], [0.0185, 0.0], [0.0172, 0.0], [0.0168, 0.01], [0.0105, 0.02], [0.0034, 0.024], [0.0034, 0.075], [0, 0.077]], g = new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 9), p = g.attributes.position, c = new Float32Array(p.count * 3); for (let i = 0; i < p.count; i++) { const y = p.getY(i); col.set(y > 0.0235 ? '#e8662a' : y > 0.001 ? '#b8322a' : y > -0.004 ? '#e6e0d0' : y > -0.028 ? '#a88452' : '#3a2f24').toArray(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g; })();
  const bob = new THREE.Mesh(fg, new THREE.MeshLambertMaterial({ vertexColors: true, emissive: 0xff7a30, emissiveIntensity: 0.0 })); bob.frustumCulled = false; G.add(bob); const hook = new THREE.Mesh(new THREE.SphereGeometry(0.0035, 6, 4), new THREE.MeshLambertMaterial({ color: 0x6a6d6c })); hook.frustumCulled = false; G.add(hook);
  // rings on the water and drops thrown up
  const NRG = 12, ringD = [...Array(NRG)].map(() => ({ t: 9, len: 1, k: 0 })), rgA = new THREE.InstancedBufferAttribute(new Float32Array(NRG * 2), 2).setUsage(THREE.DynamicDrawUsage), ringG = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); ringG.setAttribute('aT', rgA); let ringI = 0;
  const ringM = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uSky: U.uSkyHor }, vertexShader: 'attribute vec2 aT; varying vec2 vT, vP; void main(){ vT = aT; vP = position.xz * 2.0; gl_Position = projectionMatrix * viewMatrix * modelMatrix * instanceMatrix * vec4(position, 1.0); }', fragmentShader: `uniform vec3 uSky; varying vec2 vT, vP; void main(){ float r = length(vP), a = 0.0, fr = vT.x; for (int i = 0; i < 3; i++) { float R = fr - float(i) * 0.17; if (R > 0.02) { float w = 0.045 + 0.03 * fr, x = (r - R) / w; a += exp(-x * x) * (1.0 - float(i) * 0.3); } } a *= (1.0 - fr) * smoothstep(1.0, 0.9, r) * vT.y; if (a < 0.01) discard; gl_FragColor = vec4(uSky * 1.05, a * 0.6);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }` });
  const rings = new THREE.InstancedMesh(ringG, ringM, NRG); rings.frustumCulled = false; rings.renderOrder = 3; rings.instanceMatrix.setUsage(THREE.DynamicDrawUsage); rings.userData.goods = 1; scene.add(rings);
  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = V3(), _s = V3(), _e = new THREE.Euler(), ZERO = new THREE.Matrix4().makeScale(0, 0, 0); for (let i = 0; i < NRG; i++) rings.setMatrixAt(i, ZERO); rings.visible = false;
  function ring(x, z, size = 0.8, k = 1, len = 1.6) { WATER.drop(x, z, 0.16 + size * 0.12, 0.03 * size * k); const i = ringI = (ringI + 1) % NRG, d = ringD[i]; d.t = 0; d.len = len; d.k = k; rings.setMatrixAt(i, _m.makeScale(size * 2, 1, size * 2).setPosition(x, yW(x) + 0.014, z)); rings.instanceMatrix.needsUpdate = true; rings.visible = true; }
  const ND = 26, DR = [...Array(ND)].map(() => ({ y: -99, x: 0, z: 0, vx: 0, vy: 0, vz: 0, w: 0 })), drops = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.008), new THREE.MeshBasicMaterial({ color: 0xffffff }), ND); drops.frustumCulled = false; drops.visible = false; drops.userData.goods = 1; drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(drops); let dropI = 0, dropLive = 0;
  function splash(x, z, n, v) { const w = yW(x); for (let i = 0; i < n; i++) { const d = DR[dropI = (dropI + 1) % ND], a = rnd() * TAU, r = v * (0.3 + rnd() * 0.5); d.x = x; d.z = z; d.y = w + 0.01; d.w = w; d.vx = Math.cos(a) * r; d.vz = Math.sin(a) * r; d.vy = v * (0.7 + rnd() * 0.9); } dropLive = 1.2; drops.visible = true; }
  // the fish at the line's end
  const fishG = new THREE.Group(), fin = new THREE.Group(), fishM = new THREE.Mesh(new THREE.BufferGeometry(), ITEMS.mats.outM.s); fishM.frustumCulled = false; fin.add(fishM); fishG.add(fin); fishG.visible = false; G.add(fishG); let fbox = null;
  const itemOf = f => ({ n: `${FISH[f.k].n}, ${cm(f.L)} cm`, t: `${FISH[f.k].n}, ${cm(f.L)} cm`, k: '~f.' + f.k, L: f.L, kg: +f.kg.toFixed(3), from: 'Canal du Val', p: 0, b: 0 });
  function showFish(f) { const B = ITEMS.made({ ...itemOf(f), i: 1 + Math.floor(rnd() * 90) }); fishM.geometry.dispose(); fishM.geometry = ITEMS.geo(B.s); fbox = B.box; fin.position.set(-fbox[0], -(fbox[1] + fbox[4]) / 2, 0); }

  // ------------------------------------------------ where you may stand, and where the float goes
  const _o = V3(), _d = V3(), ctrl = () => XR.ctrl.find(c => c.userData.hand === 'right');
  function spot() {                                          // '' | wharf | lock | boat
    const p = PL.pos, az = Math.abs(p.z); if (PL.sit) return ''; if (ROW?.R.on) return Math.abs(ROW.R.v) < 0.15 && Math.abs(ROW.R.w) < 0.12 ? 'boat' : '';
    if (p.y < -2.7 && p.y > -3.7 && az > C.water && az < C.water + 2 && p.x > C.wharfX[0] && p.x < C.wharfX[1]) return 'wharf';
    if (p.y > -0.6 && p.y < 1 && az > C.water && az < C.water + 2.2 && p.x > C.wharfX[1] && p.x < C.lock.x1 + 3) return 'lock'; return '';
  }
  const inHull = (x, z, k = 0.35) => { for (const b of BOATS.list) { if (b === ROW?.boat && ROW.R.on || b.g.visible === false) continue; const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z; if (Math.abs(dx * c - dz * s) < b.len / 2 + k && Math.abs(dx * s + dz * c) < b.beam / 2 + k) return b; } return null; };
  const lav = (P.FEATURES ?? []).find(f => f.kind === 'lavoir'), okWater = (x, z) => Math.abs(z) < (lav && Math.sign(z) === lav.side && Math.abs(x - lav.x) < lav.w / 2 + 0.4 ? C.water - lav.deep - 0.35 : P.BRIDGES.some(b => Math.abs(x - b.x) < b.w / 2 + 0.3) ? C.water - P.BRIDGE.pier - 0.3 : C.water - 0.4) && x > C.wharfX[0] - 4 && x < C.lock.x1 + 6 && !inHull(x, z) && Math.abs(x - C.lock.x0) > 1.6 && Math.abs(x - C.lock.x1) > 1.6;
  function aim(where) {                                       // the water you look at: 2 to 9 m out; null: not over water
    const c = xrOn() ? ctrl() : null, m = c ?? camera; m.updateWorldMatrix(true, false); _o.setFromMatrixPosition(m.matrixWorld); _d.set(0, 0, -1).transformDirection(m.matrixWorld); const w = yW(PL.pos.x), hl = Math.hypot(_d.x, _d.z); if (hl < 0.05) return null;
    const ux = _d.x / hl, uz = _d.z / hl; let r = _d.y < -0.06 ? (_o.y - w) / -_d.y * hl : 7; const edge = where === 'boat' ? 1.4 : (Math.abs(PL.pos.z) - C.water + 0.7) / Math.max(0.05, -uz * Math.sign(PL.pos.z)); if (edge < 0 || edge > 7.5 || where !== 'boat' && uz * Math.sign(PL.pos.z) > -0.12) return null;
    if (_d.y < -0.06 && r < edge - 1.2 && where !== 'boat') return null; r = clamp(Math.max(edge, 1.7), 8, r); if (PL.pos.y > -1) r = Math.max(r, 2.2);
    for (let q = r; q >= Math.max(edge, 1.4); q -= 0.25) { const x = _o.x + ux * q, z = _o.z + uz * q; if (okWater(x, z)) { let clear = true; for (let k = 0.35; k < 1; k += 0.1) if (inHull(_o.x + ux * q * k, _o.z + uz * q * k, 0.05)) clear = false; if (clear) return [x, z]; } }
    S.why = inHull(_o.x + ux * r, _o.z + uz * r, 0.6) ? 'A boat is in the way' : 'No room to cast there'; return null;
  }
  const lockQuiet = () => !LOCK.S.seq.length && !LOCK.S.busy && LOCK.S.gate.up === LOCK.S.want.up && LOCK.S.gate.low === LOCK.S.want.low;
  const seller = () => { const m = dateOf(o.day()).m; return m > 10 || m < 4 ? 'Tabac-presse, Quai Nord' : 'Location de barques'; };   // the boat hire is laid up from November to March
  function barred() {                                         // why you may not fish now ('' : you may)
    const d = o.day(); if (rod() && specOf(rod()).hire && rod().d < d) return 'The hired rod was for yesterday';
    if (!bag().some(it => specOf(it).permit && (it.d ?? d) === d)) return bag().some(it => specOf(it).permit) ? 'Your permit has run out: a new one at the ' + seller() + ' (12,00 €)' : 'You need the day\'s permit: ' + seller() + ', 12,00 €';
    if (o.el() < -5.3) return 'Too dark to fish: it opens again half an hour before sunrise'; if (o.storm() > 0.35) return 'Not with a rod under a thunderstorm'; return '';
  }
  // what the place is like (angling.mjs)
  function place(x, z) {
    let hull = 0; for (const b of BOATS.list) { const c = Math.cos(b.yaw), s = Math.sin(b.yaw), dx = x - b.x, dz = z - b.z, e = Math.hypot(Math.max(0, Math.abs(dx * c - dz * s) - b.len / 2), Math.max(0, Math.abs(dx * s + dz * c) - b.beam / 2)); if (b !== ROW?.boat || !ROW.R.on) hull = Math.max(hull, 1 - e / 1.8); }
    let shade = 0; for (const b of P.BRIDGES) shade = Math.max(shade, 1 - (Math.abs(x - b.x) - b.w / 2) / 3); const az = Math.abs(z), reeds = sm(-93, -103, x), lock = sm(92, 97, x);
    const at = { hull: clamp(0, 1, hull), shade: clamp(0, 1, shade), reeds, lock, wall: sm(3.2, 4.3, az), deep: sm(2.4, 1, az) }; at.open = Math.max(0, 1 - at.hull - at.shade - reeds - lock - at.wall); return at;
  }
  const env = () => ({ day: o.day(), el: o.el(), rain: o.rain(), over: o.over(), storm: o.storm(), wind: o.wind(), at: place(S.at[0], S.at[1]) });

  // ------------------------------------------------ doing it
  // the aiming dot would sit right on the float you are watching: gone while the line is out
  const dot = document.getElementById('cross'), go = (st, t = 0) => { S.st = st; S.t = t; cardKey = ''; if (dot) dot.style.visibility = st === 'off' || st === 'out' || st === 'cast' ? '' : 'hidden'; };
  function takeOut() { if (!made) { butt.geometry = ITEMS.geo(ITEMS.made({ k: '~butt', n: 'butt', i: 1 }).s); made = true; } paint(specOf(rod()).hire ? '#4a2a22' : '#27352f'); G.visible = true; S.x0 = PL.pos.x; S.z0 = PL.pos.z; S.yaw = face(); S.el = 0.9; Bp.set(0, 0, 0); swing(true); ITEMS.S.quiet = ITEMS.S.out = true; ITEMS.drawHint(); }
  function away(t) { if (!on()) return; go('off'); S.fish = S.F = null; G.visible = fishG.visible = false; ITEMS.S.quiet = ITEMS.S.out = false; ITEMS.drawHint(); card(null); if (t) say(t); }
  function lineIn(t) { S.F = S.fish = null; fishG.visible = false; go('out'); S.len = 1.1; if (t) say(t); }
  const face = () => { if (xrOn()) { const c = ctrl() ?? camera; c.updateWorldMatrix(true, false); _d.set(0, 0, -1).transformDirection(c.matrixWorld); return Math.atan2(-_d.x, -_d.z); } return PL.yaw; };
  // E, a click, the trigger, USE. false: nothing to do with fishing
  function use() {
    if (S.st === 'off' || S.st === 'out') {
      if (!rod() || ITEMS.S.placing || ITEMS.S.mode || SHOP.S.open) return false; const w = spot(); if (!w || S.st === 'off' && w === 'lock' && LOCK.nearPost(PL.pos)) return false; S.why = ''; const a = aim(w); if (!a) { if (S.st === 'off' && (w === 'boat' || ROW?.canBoard(PL.pos))) return false; if (S.why) { say(S.why); return true; } if (S.st === 'out') say('Look at the water to cast'); return S.st === 'out'; }
      const no = o.ice?.() ? 'The canal is frozen over' : barred(); if (no) { if (S.st === 'out') away(); say(no); return true; } if (PL.pos.x > C.wharfX[1] - 3 && !lockQuiet()) { say('Wait until the lock is still'); return true; }
      if (S.st === 'off') takeOut(); S.at = a; S.yaw = Math.atan2(-(a[0] - PL.pos.x), -(a[1] - PL.pos.z)); S.x0 = PL.pos.x; S.z0 = PL.pos.z; o.hush?.(); go('cast'); return true;
    }
    if (S.st === 'wait') { lineIn('Line in'); ring(S.at[0], S.at[1], 0.4, 0.7); }
    else if (S.st === 'nibble') { S.strike = 0.5; say('Too soon: it let go'); go('wait'); S.next = 2 + waitFor(env(), rnd) * 0.7; ring(S.at[0], S.at[1], 0.5, 0.8); }
    else if (S.st === 'bite') { S.strike = 0.6; const d = Math.hypot(S.at[0] - PL.pos.x, S.at[1] - PL.pos.z); S.F = hooked(S.fish, d); S.wander = 0; S.wv = (rnd() < 0.5 ? -1 : 1) * 0.3; S.base = Math.atan2(S.at[0] - PL.pos.x, S.at[1] - PL.pos.z); showFish(S.fish); splash(S.at[0], S.at[1], 8, 1.3); ring(S.at[0], S.at[1], 0.9, 1); go('fight'); buzz(0.8, 160); }
    else if (S.st === 'show') { if (S.card.no) letGo(); else keep(); }
    return true;
  }
  // Q, the right A: let the fish go, or line in, or put the rod away; false: not fishing
  function off() { if (!on()) return false; if (S.st === 'show') letGo(); else if (S.st === 'fight') { S.F.end = 'cut'; } else if (S.st === 'land' || S.st === 'drop' || S.st === 'bag') return true; else if (S.st === 'out' || S.st === 'cast') away('Rod folded'); else lineIn('Line in'); return true; }
  function key(c) { if (!on()) return false; if (c === 'KeyQ') return off(); if (c === 'KeyG' || c === 'KeyC') return true; if (c === 'KeyB') { if (busy()) return true; away(); return false; } return /^Digit/.test(c) && busy(); }
  function keep() { const it = itemOf(S.fish); it.d = o.day(); bag().push(it); const k = S.fish.k; if (k === 'brochet' || k === 'sandre') { if (S.kept.day !== o.day()) S.kept = { day: o.day() }; S.kept[k] = (S.kept[k] ?? 0) + 1; } say(`${it.n} · ${kgs(S.fish.kg)} · in the bag · the Poissonnerie buys fresh fish`); go('bag'); }
  function letGo() { say(`The ${FISH[S.fish.k].en} swims off`); fishG.getWorldPosition(_p); S.from = [_p.x, _p.y, _p.z]; go('drop'); }
  function landed() {
    const f = S.fish, rec = note(ANGLER.book, f, o.day()), kept = S.kept.day === o.day() ? S.kept : {}, no = mayKeep(f.k, f.L, o.day(), kept); S.card = { n: FISH[f.k].n, en: FISH[f.k].en, l: `${cm(f.L)} cm · ${kgs(f.kg)}`, rec: rec ? ANGLER.book[f.k].n === 1 ? 'your first' : 'your best' : '', no }; go('show'); buzz(0.4, 60); o.saved?.();
  }
  // the headset's right controller while the rod is out: A lines in, lets go or folds; the grip puts nothing down. true: taken
  let vrA = false; function vr(gp) { const a = !!gp.buttons[4]?.pressed; if (!on() && !vrA) return false; if (a && !vrA) off(); vrA = a; return true; }
  const buzz = (k, ms) => { try { if (xrOn()) ctrl()?.userData.gp?.hapticActuators?.[0]?.pulse?.(k, ms); else if (o.touch) navigator.vibrate?.(ms * k); } catch { } };

  // ------------------------------------------------ the rod's hold, its bend, the line
  const B = V3(), D = V3(), Tip = V3(), Bp = V3(), Bv = V3(), Fp = V3(), Ld = V3(), Ax = V3(), Nn = V3(), Bb = V3(), cur = V3(), dir = V3(), gp = [...Array(6)].map(V3), gd = [...Array(6)].map(V3), G_AT = [3, 6, 9, 12, 15, 18]; let vEl = 0, vVel = 0;
  const px = () => xrOn() ? 0.0011 : 2 * Math.tan(camera.fov * Math.PI / 360) / Math.max(200, renderer.domElement.height);
  // the fish hangs where you look, but over the water, not back over the wharf
  const overWater = y => { if (ROW?.R.on) return y; const a = PL.pos.z > 0 ? 0 : Math.PI, d = ((y - a + Math.PI) % TAU + TAU) % TAU - Math.PI; return a + clamp(-0.8, 0.8, d); };
  function hold(dt) {
    const c = xrOn() ? ctrl() : null;
    if (c) { c.updateWorldMatrix(true, false); B.setFromMatrixPosition(c.matrixWorld); D.set(0, 0, -1).transformDirection(c.matrixWorld); const e = Math.asin(clamp(-1, 1, D.y)); vVel += ((e - vEl) / Math.max(dt, 1e-3) - vVel) * 0.4; vEl = e; }
    else {
      const st = S.st, t = S.t; let e = 0.16, k = 7; if (st === 'cast') { e = t < 0.42 ? 0.2 + 1.75 * sm(0, 0.42, t) : 1.95 - 1.55 * sm(0.42, 0.66, t); k = 40; } else if (st === 'out') { e = 0.62; k = 4; } else if (st === 'fight') { e = 0.78 - 0.12 * S.F.t; k = 5; } else if (st === 'land') { e = S.elShow * sm(0, 0.9, t) + 0.7 * (1 - sm(0, 0.9, t)); k = 12; } else if (st === 'show' || st === 'bag') { e = S.elShow ?? 1.2; k = 6; } else if (st === 'drop') { e = 0.8; k = 3; } if (S.strike > 0) { e += 0.55 * sm(0, 0.25, S.strike); k = 16; }
      S.el += (e - S.el) * Math.min(1, dt * k); const w = st === 'out' ? PL.yaw : st === 'fight' ? S.fyaw ?? S.yaw : st === 'land' || st === 'show' || st === 'bag' ? overWater(PL.yaw) : Math.atan2(-(S.at[0] - PL.pos.x), -(S.at[1] - PL.pos.z)); let da = ((w - S.yaw + Math.PI) % TAU + TAU) % TAU - Math.PI; S.yaw += da * Math.min(1, dt * 5);
      const sy = Math.sin(S.yaw), cy = Math.cos(S.yaw), eye = PL.pos.y + PL.eye, near = camera.aspect < 1 ? 0.6 : 1; B.set(PL.pos.x + cy * 0.25 * near - sy * 0.36, eye - 0.4, PL.pos.z - sy * 0.25 * near - cy * 0.36); D.set(-sy * Math.cos(S.el), Math.sin(S.el), -cy * Math.cos(S.el));
    }
    S.bend += (S.load - S.bend) * Math.min(1, dt * 9);
  }
  function build() {
    // butt: its x along the rod, its z (the reel) hanging down
    Nn.set(0, -1, 0).addScaledVector(D, D.y); if (Nn.lengthSq() < 1e-4) Nn.set(1, 0, 0); Nn.normalize(); Bb.crossVectors(Nn, D).normalize(); _m.makeBasis(D, Bb, Nn); _p.set(0.24, -0.017, 0).applyMatrix4(_m).add(B); butt.matrix.copy(_m).setPosition(_p); butt.matrixWorldNeedsUpdate = true;
    // the blank bends toward its load, most near the tip
    Ld.copy(S.pull ?? Fp).sub(Tip); if (Ld.lengthSq() < 1e-6) Ld.set(0, -1, 0); Ld.normalize(); Ax.crossVectors(D, Ld); if (Ax.lengthSq() < 1e-5) Ax.copy(Bb); Ax.normalize(); const most = Math.acos(clamp(-1, 1, D.dot(Ld))) * 0.92, A = Math.min(most, S.bend * 1.45 + 0.05 * Math.sin(performance.now() / 700) * 0.12), ds = BLANK / NR, q = px(), cx = camera.matrixWorld.elements; cur.copy(B).addScaledVector(D, 0.07); let g = 0;
    for (let j = 0; j <= NR; j++) { const v = j / NR; dir.copy(D).applyAxisAngle(Ax, A * Math.pow(v, 1.9)); if (j) cur.addScaledVector(dir, ds); const far = Math.hypot(cur.x - cx[12], cur.y - cx[13], cur.z - cx[14]), r = Math.max(0.0092 * Math.pow(1 - v, 0.85) + 0.0011, Math.min(far * q * 0.42, 0.011)); Nn.crossVectors(dir, Bb); for (let i = 0; i < NS; i++) { const a = i / NS * TAU, ca = Math.cos(a), sa = Math.sin(a), k = (j * NS + i) * 3, nx = Bb.x * ca + Nn.x * sa, ny = Bb.y * ca + Nn.y * sa, nz = Bb.z * ca + Nn.z * sa; bn[k] = nx; bn[k + 1] = ny; bn[k + 2] = nz; bp[k] = cur.x + nx * r; bp[k + 1] = cur.y + ny * r; bp[k + 2] = cur.z + nz * r; }
      if (j === G_AT[g]) { gp[g].copy(cur); gd[g].copy(dir); g++; } }
    Tip.copy(cur); bg.attributes.position.needsUpdate = bg.attributes.normal.needsUpdate = true;
    for (let i = 0; i < 6; i++) { const r = 0.0135 - i * 0.0016; Ax.crossVectors(gd[i], Bb); _p.copy(gp[i]).addScaledVector(Ax, (Ax.y > 0 ? -1 : 1) * (r + 0.005)); _m.makeBasis(Bb, Ax, gd[i]).scale(_s.set(r, r, r)).setPosition(_p); guides.setMatrixAt(i, _m); gp[i].copy(_p); } guides.instanceMatrix.needsUpdate = true;
  }
  // from the reel through the rings to the tip, then to the float (or the fish) with some slack
  function thread(end, sag) { let k = 0; const put = v => { v.toArray(lp, k); k += 3; }; for (let i = 0; i < 6; i++) put(gp[i]); const n = NL - 7; for (let i = 1; i <= n; i++) { const v = i / n; _p.lerpVectors(gp[5], end, v); _p.y -= sag * 4 * v * (1 - v) * (0.7 + 0.6 * v); put(_p); } put(end); lg.attributes.position.needsUpdate = true; }
  // a weight on a string under the tip (the float at rest, the fish at the line's end)
  function swing(reset, dt = 0, len = S.len, drag = 1.6) { if (reset || Bp.distanceToSquared(Tip) > 90) { Bp.copy(Tip); Bp.y -= len; Bv.set(0, 0, 0); return; } for (let n = 0; n < 3; n++) { const h = dt / 3; if (h <= 0) return; Bv.y -= 9.8 * h; Bv.multiplyScalar(Math.max(0, 1 - drag * h)); _p.copy(Bp).addScaledVector(Bv, h); _s.copy(_p).sub(Tip); const l = _s.length(); if (l > len) _p.copy(Tip).addScaledVector(_s, len / l); Bv.copy(_p).sub(Bp).divideScalar(h).clampLength(0, 9); Bp.copy(_p); } }

  // ------------------------------------------------ the card: what to do, the strain of the line, the fish
  const cv = document.createElement('canvas'), CW = 460, CH = 128; cv.width = CW; cv.height = CH; cv.style.cssText = 'position:fixed;display:none;z-index:2;pointer-events:none;left:50%;transform:translateX(-50%);border-radius:8px'; document.body.appendChild(cv); const g = cv.getContext('2d'), ctex = new THREE.CanvasTexture(cv); ctex.colorSpace = THREE.SRGBColorSpace; const cpl = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.128), new THREE.MeshBasicMaterial({ map: ctex, transparent: true, depthTest: false, depthWrite: false, toneMapped: false })); cpl.position.set(0, -0.26, -0.9); cpl.renderOrder = 998; cpl.visible = false; cpl.userData.goods = 1; camera.add(cpl); let cardKey = '', cardOn = null;
  const E = () => xrOn() ? 'trigger' : o.touch ? 'USE' : 'E', Q = () => xrOn() ? 'A' : o.touch ? '' : 'Q';
  const text = (t, x, y, f, c, a = 'left') => { g.font = f; g.fillStyle = c; g.textAlign = a; g.fillText(t, x, y, a === 'left' ? CW - x - 16 : CW - 32); };
  function card(kind, a = 0, b = 0) {
    const k = kind ? kind + '|' + a + '|' + b + '|' + E() : ''; if (cardOn !== kind) { cardOn = kind; const x = xrOn(); cv.style.display = kind && !x ? 'block' : 'none'; } cpl.visible = !!kind && xrOn(); if (!kind || k === cardKey) return; cardKey = k; const small = kind === 'hint', h = small ? 44 : CH; g.clearRect(0, 0, CW, CH); g.textBaseline = 'alphabetic'; g.fillStyle = 'rgba(28,30,28,0.88)'; g.fillRect(small ? 40 : 0, 0, small ? CW - 80 : CW, h);
    if (small) text(a, CW / 2, 29, '600 17px system-ui, sans-serif', '#ece8df', 'center');
    else if (kind === 'fight') { text(b, 18, 32, '600 18px system-ui, sans-serif', '#ece8df'); const x0 = 18, w = CW - 36, y = 50, v = clamp(0, 1, a / 100); const q = g.createLinearGradient(x0, 0, x0 + w, 0); q.addColorStop(0, '#6d7f8a'); q.addColorStop(0.16, '#6f8f52'); q.addColorStop(0.62, '#7d9a4a'); q.addColorStop(0.8, '#d0a03a'); q.addColorStop(1, '#b8412c'); g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(x0 - 2, y - 2, w + 4, 30); g.globalAlpha = 0.35; g.fillStyle = q; g.fillRect(x0, y, w, 26); g.globalAlpha = 1; g.fillRect(x0, y, w * v, 26); g.fillStyle = '#f2ecd8'; g.fillRect(x0 + w * v - 2, y - 4, 4, 34); text('slack', x0, 104, '14px system-ui, sans-serif', '#a9b4b9'); text('the line', CW / 2, 104, '14px system-ui, sans-serif', '#a9b4b9', 'center'); g.font = '14px system-ui, sans-serif'; g.textAlign = 'right'; g.fillStyle = '#d98a78'; g.fillText('breaks', x0 + w, 104); }
    else if (kind === 'fish') { const c = S.card; g.strokeStyle = '#c9a24a'; g.lineWidth = 3; g.strokeRect(4, 4, CW - 8, CH - 8); text(c.n, 20, 40, 'bold 28px Georgia, serif', '#f2ecd8'); const nw = g.measureText(c.n).width; text(c.en + (c.rec ? ' · ' + c.rec : ''), 32 + nw, 39, 'italic 18px Georgia, serif', '#c4bda9'); text(c.l, 20, 72, 'bold 21px system-ui, sans-serif', '#e8c45a'); const go2 = Q() ? ` · ${Q()}: let it go` : ''; text(c.no ? `${c.no.charAt(0).toUpperCase() + c.no.slice(1)} · ${E()}: let it go` : `${E()}: keep it${go2}`, 20, 103, '600 17px system-ui, sans-serif', c.no ? '#e0a08c' : '#cfe0a8'); }
    ctex.needsUpdate = true; const W = Math.min(CW, innerWidth - 24); Object.assign(cv.style, { width: W + 'px', height: W * CH / CW + 'px', bottom: o.touch ? 'auto' : '16px', top: o.touch ? (innerHeight > innerWidth ? '92px' : '40px') : 'auto', left: o.touch && innerHeight < innerWidth ? '10px' : '50%', transform: o.touch && innerHeight < innerWidth ? 'none' : 'translateX(-50%)' });   // on a phone held sideways: left, clear of the fish and the buttons
  }
  const touch = () => !on() ? null : S.st === 'show' ? [[S.card.no ? '' : 'LET GO', off]] : S.st === 'fight' || S.st === 'land' || S.st === 'drop' || S.st === 'bag' ? [] : [[S.st === 'out' ? 'FOLD' : 'LINE IN', off]];

  // ------------------------------------------------ every frame
  let time = 0, dayN = -1, told = '', cool = 0; const _t = [0, 0];
  function update(dt) {
    time += dt; for (let i = 0; i < NRG; i++) { const d = ringD[i]; if (d.t < 1) d.t += dt / d.len; rgA.setXY(i, Math.min(1, d.t), d.t < 1 ? d.k : 0); } if (rings.visible) { rgA.needsUpdate = true; rings.visible = ringD.some(d => d.t < 1); }
    if (dropLive > 0) { dropLive -= dt; drops.material.color.copy(U.uSkyHor.value).multiplyScalar(1.1); DR.forEach((d, i) => { if (d.y > d.w) { d.vy -= 9.8 * dt; d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; drops.setMatrixAt(i, _m.makeTranslation(d.x, d.y, d.z)); } else drops.setMatrixAt(i, ZERO); }); drops.instanceMatrix.needsUpdate = true; if (dropLive <= 0) drops.visible = false; }
    if (dayN !== o.day()) { dayN = o.day(); const L = bag(); for (let i = L.length - 1; i >= 0; i--) if (specOf(L[i]).hire && (L[i].d ?? dayN) < dayN) { L.splice(i, 1); away(); say('The hired rod went back to the Location de barques'); } }
    if (!on()) { const w = rod() && !ITEMS.S.placing && !ITEMS.S.mode ? spot() : ''; if (w !== S.spot) { S.spot = w; ITEMS.drawHint(); if (w && w !== told) say(`${w === 'boat' ? 'At rest' : w === 'lock' ? 'Beside the lock' : 'At the water\'s edge'} · look at the water, ${E()}: cast`); told = w; } return; }
    if (!rod() || !spot() && !busy() || PL.sit) { away(); return; } S.t += dt; S.strike = Math.max(0, S.strike - dt); cool = Math.max(0, cool - dt);
    const moved = ROW?.R.on ? 0 : Math.hypot(PL.pos.x - S.x0, PL.pos.z - S.z0); if (moved > 0.7 && S.st !== 'out') { if (moved > 4 || !busy()) { away('Rod folded'); return; } } if (S.st === 'out' && moved > 2.2) { away('Rod folded'); return; }
    // the hour, a storm, the lock at work, a boat coming through
    if (S.st === 'wait' || S.st === 'nibble' || S.st === 'bite' || S.st === 'cast') { if ((S.over -= dt) <= 0) { S.over = 0.5; const no = o.el() < -5.3 ? 'Too dark to fish on: line in' : o.storm() > 0.35 ? 'Thunder: line in' : S.at[0] > C.lock.x0 - 6 && !lockQuiet() ? 'The lock is working: line in' : inHull(S.at[0], S.at[1], 1.6)?.B.kind === 'cruiser' ? 'A boat is coming through: line in' : ''; if (no) { ring(S.at[0], S.at[1], 0.4, 0.7); lineIn(no); } } }
    hold(dt); const t = S.t, w = yW(S.at[0]), wv = wave(S.at[0], time) + WATER.h(S.at[0], S.at[1]); S.pull = null; let sag = 0.05, end = Bp; bob.visible = hook.visible = true; let hid = false;
    if (S.st === 'out') { S.load = 0.05; swing(false, dt); Fp.copy(Bp); card('hint', `${E()}: cast${Q() ? ` · ${Q()}: fold the rod` : ''}`); }
    else if (S.st === 'cast') {
      const rel = xrOn() ? 0.18 : 0.6, fly = 0.35 + 0.055 * Math.hypot(S.at[0] - PL.pos.x, S.at[1] - PL.pos.z); card(null); if (t < rel) { S.load = 0.12; swing(false, dt, 1.0, 0.8); Fp.copy(Bp); S.f0 = null; } else { S.f0 ??= [Bp.x, Bp.y, Bp.z]; const k = Math.min(1, (t - rel) / fly); S.load = 0.16 * (1 - k); Fp.set(S.f0[0] + (S.at[0] - S.f0[0]) * k, S.f0[1] + (w - S.f0[1]) * k + 4 * 0.9 * k * (1 - k), S.f0[2] + (S.at[1] - S.f0[2]) * k); sag = -0.25 * (1 - k) + 0.3 * k;
        if (k >= 1) { ring(S.at[0], S.at[1], 0.9, 1, 1.9); splash(S.at[0], S.at[1], 6, 1.1); S.next = waitFor(env(), rnd); S.fish = null; go('wait'); } }
    } else if (S.st === 'wait') { card('hint', o.touch ? 'Wait for the float to go under' : `Wait for the float to go under · ${Q()}: line in`); S.load = 0.04; Fp.set(S.at[0], w + wv, S.at[1]); sag = 0.32; if (t > S.next) { S.fish = S.force ?? draw(env(), rnd); S.force = null; S.dips = 1 + Math.floor(rnd() * 3); S.next = 0.9 + rnd() * 0.6; go('nibble'); ring(S.at[0], S.at[1], 0.35, 0.8, 1.1); buzz(0.25, 40); } }
    else if (S.st === 'nibble') { card('hint', 'A nibble … wait'); const k = Math.max(0, Math.sin(Math.min(1, t / 0.45) * Math.PI)); Fp.set(S.at[0] + 0.02 * k, w + wv - 0.05 * k, S.at[1]); S.load = 0.05 + 0.03 * k; sag = 0.3; if (t > S.next) { if (--S.dips <= 0) { S.next = 1.45 - 0.35 * Math.min(1, S.fish.kg) * 0.5 + (o.touch || xrOn() ? 0.35 : 0); S.bx = (rnd() - 0.5) * 0.9; S.bz = -Math.sign(PL.pos.z || 1) * (0.2 + rnd() * 0.4); go('bite'); ring(S.at[0], S.at[1], 0.6, 1); buzz(0.7, 130); } else { S.next = 0.8 + rnd() * 1.1; S.t = 0; ring(S.at[0], S.at[1], 0.35, 0.8, 1.1); buzz(0.25, 40); } } }
    else if (S.st === 'bite') { card('hint', `It is under! ${E()}: strike`); const k = sm(0, 0.35, t); Fp.set(S.at[0] + S.bx * t * 0.6, w - 0.02 - 0.3 * k, S.at[1] + S.bz * t * 0.6); S.load = 0.1; sag = 0.18 * (1 - k); hid = t > 0.3; if (xrOn() && vVel > 2.4) use(); else if (t > S.next) { say('Too late: it took the bait and went'); go('wait'); S.next = 3 + waitFor(env(), rnd) * 0.8; ring(S.at[0], S.at[1], 0.5, 0.8); } }
    else if (S.st === 'fight') {
      const F = S.F, reel = o.held() && t > 0.35; if (F.end !== 'cut') fight(F, dt, reel, rnd); if (F.run > 0 && rnd() < dt * 1.6) S.wv = -S.wv * (0.6 + rnd()); S.wander += S.wv * dt * (F.run > 0 ? 1.3 : 0.35) * (0.35 + F.s) * Math.min(1, 3.2 / F.d); if (Math.abs(S.wander) > 0.85) S.wv = -Math.sign(S.wander) * Math.abs(S.wv);
      let r = Math.max(1.5, F.d * 0.94 + 0.4), a = S.base + S.wander, x = PL.pos.x + Math.sin(a) * r, z = PL.pos.z + Math.cos(a) * r; const zl = C.water - 0.35; if (Math.abs(z) > zl) { z = Math.sign(z) * zl; } if (!ROW?.R.on && Math.sign(PL.pos.z) * z > zl - 0.02) z = Math.sign(PL.pos.z) * zl; x = clamp(C.wharfX[0] - 4, C.lock.x1 + 6, x); const hb = inHull(x, z, 0.15); if (hb) { x = S.at[0]; z = S.at[1]; S.wv = -S.wv; }
      const k = Math.min(1, dt * 5); S.at[0] += (x - S.at[0]) * k; S.at[1] += (z - S.at[1]) * k; S.fyaw = Math.atan2(-(S.at[0] - PL.pos.x), -(S.at[1] - PL.pos.z)); const near = clamp(0, 1, (0.62 - F.s) / 0.3) * clamp(0, 1, (5.5 - F.d) / 2.5), w2 = yW(S.at[0]); Fp.set(S.at[0], w2 - 0.12 * (1 - near), S.at[1]); S.load = 0.12 + 0.72 * F.t; sag = 0.12 * (1 - Math.min(1, F.t * 3)); hid = true;
      if (cool <= 0 && (F.run > 0 || near > 0.4)) { cool = 0.28 + rnd() * 0.3; ring(S.at[0], S.at[1], 0.35 + Math.min(0.8, S.fish.L), 0.9, 1.2); if (near > 0.3) splash(S.at[0], S.at[1], 5 + Math.floor(8 * S.fish.L), 1 + S.fish.L); buzz(0.2 + 0.6 * F.t, 90); }
      // tired and close, it comes up on its side
      fishG.visible = near > 0.05; if (fishG.visible) { fishG.position.set(S.at[0], w2 - 0.05 * (1 - near) - 0.3 * (fbox[4] - fbox[1]), S.at[1]); fishG.rotation.set(0.35 * Math.sin(time * 9), S.fyaw + Math.PI / 2 + Math.PI + 0.35 * Math.sin(time * 7) * (0.3 + F.s), 0, 'YXZ'); }
      card('fight', Math.round(F.t * 50) * 2, F.t > 0.8 ? `Let go! The line will not hold` : F.run > 0 && F.t > 0.45 ? 'It runs: ease off' : F.slack > 0.5 ? `Slack: hold ${E()} and reel` : `Hold ${E()} to reel · ${F.d.toFixed(1).replace('.', ',')} m`);
      if (F.end) { if (F.end === 'land') { S.big = S.fish.L > 1.1; const D2 = 0.62 + S.fish.L * 0.95; S.elShow = Math.acos(Math.min(0.9, (D2 - 0.36) / ROD)); S.from = [S.at[0], yW(S.at[0]), S.at[1]]; go('land'); fishG.visible = true; splash(S.at[0], S.at[1], 12, 1.6); card(null); } else { const L = { snap: 'The line broke: it is gone', off: 'Slack line: it shook the hook', cut: 'You let it run free' }; ring(S.at[0], S.at[1], 0.9, 1); lineIn(L[F.end]); } }
    }
    if (S.st === 'land' || S.st === 'show' || S.st === 'bag') {
      const f = S.fish, sy = Math.sin(S.yaw), cy = Math.cos(S.yaw), D2 = 0.62 + f.L * 0.95, k = S.st === 'land' ? sm(0, 1, t / 0.95) : 1, eye = PL.pos.y + PL.eye;
      if (S.big) {                                            // too long to lift: it lies along the edge at your feet
        const x = PL.pos.x - sy * 0.2, z = ROW?.R.on ? PL.pos.z - cy * 1.3 : Math.sign(PL.pos.z) * (C.water - 1.15), yy = yW(x); fishG.position.set(S.from[0] + (x - f.L / 2 - S.from[0]) * k, yy - 0.02 + 0.015 * Math.sin(time * 1.3), S.from[2] + (z - S.from[2]) * k); fishG.rotation.set(0.12 * Math.sin(time * 1.7), 0.04 * Math.sin(time * 1.3), 0); S.elShow = 0.35; if (cool <= 0) { cool = 1.4 + rnd(); ring(x, z, 0.9, 0.6); }
        Fp.copy(fishG.position); S.load = 0.35; sag = 0.05;
      } else {
        const mx = PL.pos.x - sy * D2, my = Math.max(yW(PL.pos.x) + f.L + 0.12, eye + f.L * 0.5 - 0.1), mz = PL.pos.z - cy * D2, sw = Math.sin(time * 1.5) * 0.03, arc = Math.sin(k * Math.PI) * 0.2; Fp.set(S.from[0] + (mx - S.from[0]) * k + cy * sw, S.from[1] + (my - S.from[1]) * k + arc, S.from[2] + (mz - S.from[2]) * k - sy * sw);
        fishG.position.copy(Fp); const flap = Math.max(0, Math.sin(time * 0.9 + 1)) ** 6 * 0.25 + (S.st === 'land' ? 0.3 : 0); _e.set(0, S.yaw + Math.PI / 2 + Math.PI + Math.sin(time * 0.8) * 0.45, 0); _q.setFromEuler(_e); fishG.quaternion.setFromAxisAngle(_s.set(0, 0, 1), -Math.PI / 2 * k + flap * Math.sin(time * 17) * 0.4).premultiply(_q); S.load = clamp(0.14, 0.8, 0.12 + f.kg * 0.22); sag = 0; if (k > 0.9 && f.L > 0.12 && cool <= 0) { cool = 0.5 + rnd() * 0.6; splash(Fp.x, Fp.z, 0, 0); }
      }
      fishG.visible = true; hid = false; S.fyaw = S.yaw;
      if (S.st === 'land' && t > 1) landed(); if (S.st === 'show') card('fish', S.card.n, S.card.no); if (S.st === 'bag') { card(null); fishG.scale.setScalar(Math.max(0.02, 1 - t / 0.3)); fishG.position.y -= t * 1.2; if (t > 0.3) { fishG.scale.setScalar(1); fishG.visible = false; S.at = [PL.pos.x - sy * 3, PL.pos.z - cy * 3]; lineIn(); } }
    } else if (S.st === 'drop') { card(null); const f = S.fish, sy = Math.sin(S.yaw), cy = Math.cos(S.yaw), r = Math.abs(PL.pos.z) > C.water ? (Math.abs(PL.pos.z) - C.water + 0.9) / Math.max(0.35, Math.abs(cy)) : 1.6, x = PL.pos.x - sy * r, z = clamp(-C.water + 0.4, C.water - 0.4, PL.pos.z - cy * r), w3 = yW(x), T = S.big ? 0.5 : 0.62, k = Math.min(1, t / T); S.load = 0.05; fishG.position.set(S.from[0] + (x - S.from[0]) * k, S.from[1] + (w3 - 0.02 - S.from[1]) * k + (S.big ? 0 : 0.9 * k * (1 - k)), S.from[2] + (z - S.from[2]) * k); fishG.rotation.set(0, S.yaw + Math.PI / 2, S.big ? 0 : -Math.PI / 2 * (1 - k)); if (!S.big) fishG.rotation.z = -Math.PI / 2 + k * (Math.PI / 2 + 0.5); swing(false, dt); Fp.copy(Bp); if (t < dt * 1.5) swing(true); if (k >= 1) { splash(x, z, 6 + Math.floor(10 * f.L), 1 + f.L); ring(x, z, 0.5 + f.L, 1, 1.8); S.at = [x, z]; lineIn(); } }
    if (!on()) return;
    build(); if (S.st === 'out' || S.st === 'cast' && t < 0.6) S.len = 1.05; thread(Fp, sag);
    // the float: upright on the water or hanging on the line; bigger with distance so that it stays a few pixels wide
    const hangs = S.st === 'land' || S.st === 'show' || S.st === 'bag' || S.st === 'fight', cam = camera.matrixWorld.elements; if (hangs) { _p.copy(gp[5]).sub(Fp); const l = Math.max(0.01, _p.length()); _p.multiplyScalar(Math.min(0.55, l * 0.4) / l); bob.position.copy(Fp).add(_p); bob.quaternion.setFromUnitVectors(_s.set(0, 1, 0), _p.normalize()); } else { bob.position.copy(Fp); const tilt = S.st === 'wait' || S.st === 'nibble' ? 0.1 * Math.sin(time * 1.7) : 0; bob.quaternion.setFromEuler(_e.set(tilt, 0, tilt * 0.7 + (S.st === 'cast' && t > 0.6 ? 1.2 : 0))); }
    const far = Math.hypot(bob.position.x - cam[12], bob.position.y - cam[13], bob.position.z - cam[14]); bob.scale.setScalar(clamp(1, 3.6, far * px() * 1.5 / 0.0185)); bob.scale.y = 1 + (bob.scale.x - 1) * 0.8; if (hid && S.st !== 'fight') bob.visible = bob.position.y > yW(bob.position.x) - 0.08; bob.material.emissiveIntensity = 0.02 + 0.28 * o.night(); hook.position.copy(bob.position); hook.position.y -= 0.16; hook.visible = S.st === 'out' || S.st === 'cast'; const day = 1 - 0.88 * o.night(); lineM.color.setRGB(0.62 * day, 0.66 * day, 0.65 * day);
    keepClear(dt);
  }
  // the birds swim round the line
  function keepClear(dt) {
    if (S.st === 'out' || S.st === 'show' || S.st === 'bag' || S.st === 'drop') return; const ax = Tip.x, az = clamp(-C.water, C.water, Tip.z), ex = S.at[0] - ax, ez = S.at[1] - az, l2 = ex * ex + ez * ez + 1e-6;
    for (const L of [o.ducks, o.swans]) for (const d of L) { if (d.st === 'fly') continue; const k = clamp(0, 1, ((d.x - ax) * ex + (d.z - az) * ez) / l2), nx = d.x - ax - ex * k, nz = d.z - az - ez * k, r = Math.hypot(nx, nz); if (r > 1.7) continue; const ux = r > 0.01 ? nx / r : 1, uz = r > 0.01 ? nz / r : 0, x = d.x + ux * 3, z = clamp(-4, 4, d.z + uz * 2.5); if (d.tgt) { d.tgt[0] = x; d.tgt[1] = z; } else d.tgt = [x, z]; d.wait = 0; if ('feed' in d) d.feed = 0; if ('dab' in d) d.dab = 0; if (r < 1) { d.x += ux * dt * 0.45 * (1.2 - r); d.z = clamp(-4.3, 4.3, d.z + uz * dt * 0.45 * (1.2 - r)); } }
  }
  // a boat under way waits for a fish on the line (cruiser.mjs asks)
  const holdBoat = (x, dir, hl) => (S.st === 'fight' || S.st === 'land') && (S.at[0] - x) * dir > 0 && (S.at[0] - x) * dir < hl + 9;
  // you stand still while a fish is on; in the boat, rowing brings the line in
  function still(f, r) { if (busy()) return true; if (on() && ROW?.R.on && Math.abs(f) + Math.abs(r) > 0.2) away('Rod folded'); return false; }

  // ------------------------------------------------ selling it, and what is saved
  SHOP.S.extra = id => id !== 'poissonnerie' ? [] : bag().filter(it => specOf(it).fish && o.day() - (it.d ?? o.day()) <= 1).map(it => { const p = worth(specOf(it).fish, it.kg); return { n: `${it.t.toUpperCase()} · ${kgs(it.kg)}`, p, it, sell() { const L = bag(), i = L.indexOf(it); if (i >= 0) L.splice(i, 1); SHOP.S.wallet = Math.round((SHOP.S.wallet + p) * 100) / 100; return `${it.t} sold · ${SHOP.euro(p)} · wallet ${SHOP.euro(SHOP.S.wallet)}`; } }; });
  const save = () => ({ book: ANGLER.book, kept: S.kept }), load = q => { if (!q || typeof q !== 'object') return; ANGLER.book = cleanBook(q.book); if (q.kept && Number.isFinite(q.kept.day)) S.kept = { day: q.kept.day | 0, brochet: q.kept.brochet | 0, sandre: q.kept.sandre | 0 }; };
  const tip = it => specOf(it).rod && !on() ? spot() ? 'E cast · ' : 'fish from a wharf edge, the lock or the boat · ' : '';
  return { S, on, use, off, key, vr, update, touch, still, holdBoat, save, load, tip, spot, aim, env, G, fishG, KINDS, closed };
}
