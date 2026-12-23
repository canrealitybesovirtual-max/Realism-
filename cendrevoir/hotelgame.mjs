import { makeHotelFront } from './hotelfront.mjs';
import { makeKiosk } from './kiosk.mjs';
import { ROOMS, NUMS, booked, RACK, HOTEL, BANK, plateOf } from './hotelplan.mjs';
import { dateOf } from './season.mjs';
// Cendrevoir: staying at the hotel, the bank and its cash machine, the newspaper kiosk (the game side).
// - The desk lists tonight's rooms (some are taken); a room is paid from the wallet and its key is yours until noon. The
//   key leaves its hook on the rack; your door opens with E, every other room stays locked, the front door lets you in at
//   night. Doors are real leaves: they swing into the room, and shut and lock behind you.
// - A bed that is yours (your room, or the beds of your own flat): sleep until 07:00 or nap for two hours; the picture
//   fades to black, the day moves on (daytime.mjs), and it fades back in.
// - The account at the Caisse du Val: 320 euros on Friday morning; the machine in the street gives 20, 50 or 100 at any
//   hour (200 a day at most) with a receipt for the bag; the counter also takes money in.
const EURO = v => v.toFixed(2).replace('.', ',') + ' €', two = n => String(n).padStart(2, '0'), START = 320, LIMIT = 200;
export function makeHotel(THREE, o) {
  const { scene, camera, P, T, merge, PL, SHOP, UP, DAY, SEATS, RAPIER, world, renderer, say, touch } = o;
  const F = makeHotelFront(THREE, scene, P, T, merge), KIO = makeKiosk(THREE, scene, P, merge), H = T.uppers.get(HOTEL), FR = H.F, K = F.K;
  const S = { key: null, until: 0, from: 0, acct: START, out: 0, outDay: -1, asleep: 0, t: 0, to: null, near: null, shows: 0, brk: -1 };
  const now = () => DAY.D.day * 1440 + DAY.D.min, valid = () => !!S.key && now() < S.until && now() >= S.from - 1;
  const at = (s, y, d) => { const w = FR.W(s, y, -d); return new THREE.Vector3(w[0], w[1], w[2]); }, toF = p => [(p.x - FR.o[0]) * FR.r[0] + (p.z - FR.o[1]) * FR.r[1], -((p.x - FR.o[0]) * FR.n[0] + (p.z - FR.o[1]) * FR.n[1])];
  const rooms = H.floors.flatMap(q => q.rooms.filter(R => R.leaf)), roomOf = p => { const [s, d] = toF(p); return rooms.find(R => Math.abs(p.y - R.y) < 1.2 && s > R.s0 && s < R.s1 && d > R.d0 && d < R.d1) ?? null; };

  // ------------------------------------------------ the doors of the rooms
  const LIGHT = new THREE.MeshBasicMaterial({ map: K.tex, vertexColors: true }), LOB = new THREE.MeshBasicMaterial({ map: K.tex, vertexColors: true }), up = new THREE.Vector3(0, 1, 0), fixed = world.createRigidBody(RAPIER.RigidBodyDesc.fixed());
  const doors = rooms.map((R, i) => {
    const q = R.doors[0], w = q.w - 0.012, h = q.h - 0.02, B = q.wall === 'B', wall = B ? R.d1 : R.d0, dc = wall - (B ? -1 : 1) * 0.022, c = new THREE.Vector3(FR.r[0] * -q.hinge, 0, FR.r[1] * -q.hinge), hall = new THREE.Vector3(FR.n[0], 0, FR.n[1]).multiplyScalar(B ? -1 : 1), Z = new THREE.Vector3().crossVectors(c, up), sg = Math.sign(Z.dot(hall)), id = plateOf(R);
    const L = 'd' + i, bx = (x, y, z, a, b, d, col, uv = null, m = null) => K.add(L, new THREE.BoxGeometry(a, b, d), col, m ?? new THREE.Matrix4().makeTranslation(x, y, z), uv), PA = '#6f523a', PD = '#5c422d', PH = '#7b5d43';      // varnished oak-stained panels
    bx(w / 2, h / 2, 0, w, h, 0.036, PA); for (const e of [-1, 1]) for (const [a, b] of [[0.18, 0.84], [1.0, h - 0.14]]) for (const [u, v] of [[0.11, 0.48], [0.54, 0.89]]) { bx(w * (u + v) / 2, (a + b) / 2, e * 0.019, w * (v - u), b - a, 0.003, PD); bx(w * (u + v) / 2, (a + b) / 2, e * 0.022, w * (v - u) - 0.07, b - a - 0.07, 0.006, PH); }
    for (const e of [-1, 1]) { bx(w - 0.065, 1.0, e * 0.021, 0.04, 0.19, 0.006, '#b8943e'); bx(w - 0.1, 1.03, e * 0.052, 0.1, 0.016, 0.016, '#d0aa4c'); bx(w - 0.06, 1.03, e * 0.036, 0.016, 0.016, 0.03, '#d0aa4c'); bx(w - 0.065, 0.95, e * 0.0245, 0.008, 0.016, 0.002, '#1a1612'); }
    const pw = id === 'B' ? 0.36 : id === 'P' ? 0.2 : 0.13, face = (s2, x, y, a, b, uv) => K.add(L, new THREE.PlaneGeometry(a, b), '#fff', new THREE.Matrix4().makeRotationY(s2 > 0 ? 0 : Math.PI).setPosition(x, y, s2 * 0.0265), uv); if (F.num[id]) face(sg, w / 2, 1.62, pw, id === 'B' ? 0.12 : pw * 0.68, F.num[id]); if (ROOMS[id]) face(-sg, w / 2, 1.56, 0.2, 0.27, F.evac);
    const m = new THREE.Mesh(K.geo(L), LIGHT); m.position.copy(at(q.u + q.hinge * (q.w / 2 - 0.006), R.y + 0.012, dc)); const base = Math.atan2(-c.z, c.x); m.rotation.y = base; m.visible = false; scene.add(m);
    // solid shut and solid open: two still boxes, one at a time
    const cub = (p, yaw) => { const s = Math.sin(yaw / 2), C = Math.cos(yaw / 2); return world.createCollider(RAPIER.ColliderDesc.cuboid(w / 2, h / 2, 0.02).setTranslation(p.x, p.y, p.z).setRotation({ x: 0, y: s, z: 0, w: C }), fixed); };
    const mid = m.position.clone().addScaledVector(c, w / 2); mid.y += h / 2; const mo = m.position.clone().addScaledVector(hall, -w / 2); mo.y += h / 2;
    const D = { R, id, m, base, sg, ang: 0, want: 0, away: 0, mid, c0: cub(mid, base), c1: cub(mo, base + sg * Math.PI / 2) }; D.c1.setEnabled(false); return D;
  });
  const name = D => D.id === 'B' ? 'Breakfast room' : D.id === 'P' ? 'Privé (staff only)' : 'Room ' + D.id, mine = D => D.id === 'B' || (D.id === S.key && valid()), inR = D => roomOf(PL.pos) === D.R;
  const facing = new THREE.Vector3(); function look() { camera.getWorldDirection(facing); return facing; }
  function nearDoor() { if (!(H.S.inside)) return null; let b = null, bd = 1.35; const f = look(); for (const D of doors) { if (Math.abs(D.mid.y - 1 - PL.pos.y) > 1.2) continue; const p = D.ang > 0.8 ? D.m.position : D.mid, dx = p.x - PL.pos.x, dz = p.z - PL.pos.z, d = Math.hypot(dx, dz); if (d < bd && (renderer.xr.isPresenting || d < 0.5 || (dx * f.x + dz * f.z) / d / (Math.hypot(f.x, f.z) || 1) > 0.45)) { bd = d; b = D; } } return b; }
  function stepDoors(dt) { const cx = camera.matrixWorld.elements, vis = H.S.vis; for (const D of doors) {
    const dx = D.mid.x - cx[12], dz = D.mid.z - cx[14]; D.m.visible = vis && dx * dx + dz * dz < 900; const d = Math.hypot(D.mid.x - PL.pos.x, D.mid.z - PL.pos.z), same = Math.abs(D.mid.y - 1 - PL.pos.y) < 1.4;
    if (D.want) { if (!same || d > 1.9) { if ((D.away += dt) > 2.5) D.want = 0; } else D.away = 0; }                // it falls shut behind you
    if (D.ang !== D.want * Math.PI / 2) { const t = D.want * Math.PI / 2; D.ang += Math.sign(t - D.ang) * Math.min(Math.abs(t - D.ang), dt * 2.4); D.m.rotation.y = D.base + D.sg * D.ang; }
    const clear = !same || Math.hypot(D.mid.x - PL.pos.x, D.mid.z - PL.pos.z) > 0.42; if (D.c0.isEnabled() !== (D.ang === 0 && (clear || D.c0.isEnabled()))) D.c0.setEnabled(D.ang === 0); const op = D.ang > 1.5 && (D.c1.isEnabled() || !same || Math.hypot(D.m.position.x - PL.pos.x, D.m.position.z - PL.pos.z) > 1.1 || d > 0.8); if (D.c1.isEnabled() !== op) D.c1.setEnabled(op); } }

  // ------------------------------------------------ in the lobby: the keys on their hooks, the lettered plates
  { const L = 'lob', pl = (F2, s, y, d, w, h, uv, out) => K.add(L, new THREE.PlaneGeometry(w, h), '#fff', F.mat(new THREE.Vector3(F2.o[0] + F2.r[0] * s - F2.n[0] * d, y, F2.o[1] + F2.r[1] * s - F2.n[1] * d), F2.yaw + (out ? 0 : Math.PI)), uv), fl = T.interiors.find(I => I.id === 'hotel').floor, fb = T.interiors.find(I => I.id === 'banque').floor;
    pl(F.A, 2.05, fl + 2.34, 6.42, 0.9, 0.2, F.cells[11], true); pl(F.A, -1.55, fl + 1.79, 6.42, 0.5, 0.34, F.cells[12], true); pl(F.B, 1.55, fb + 2.11, 3.609, 1.5, 0.18, F.cells[13], true); S.fl = fl; const m = new THREE.Mesh(K.geo(L), LOB); m.matrixAutoUpdate = false; scene.add(m); S.plates = m; }
  const slotOf = i => { const c = i % RACK.cols, r = Math.floor(i / RACK.cols); return [2.05 + (RACK.cols / 2 - c - 0.5) * RACK.dx, S.fl + RACK.y0 + (RACK.rows - 1 - r) * RACK.dy + 0.028]; };
  { const B = (a, b, c, col, x, y, z = 0) => K.add('key', new THREE.BoxGeometry(a, b, c), col, new THREE.Matrix4().makeTranslation(x, y, z)); K.add('key', new THREE.TorusGeometry(0.012, 0.0022, 5, 10), '#d8b858', new THREE.Matrix4().makeTranslation(0, -0.012, 0)); B(0.046, 0.072, 0.016, '#7a2428', 0.004, -0.06); B(0.036, 0.02, 0.0175, '#d8b858', 0.004, -0.055); B(0.006, 0.055, 0.004, '#c9b070', -0.02, -0.05, 0.012); B(0.018, 0.016, 0.004, '#c9b070', -0.02, -0.026, 0.012); B(0.012, 0.01, 0.004, '#c9b070', -0.016, -0.074, 0.012); }
  const KEYS = new THREE.InstancedMesh(K.geo('key'), LOB, NUMS.length), _m = new THREE.Matrix4(); KEYS.frustumCulled = false; scene.add(KEYS); let keySig = '';
  function hang() { const d = night(), sig = S.key + '|' + d; if (sig === keySig) return; keySig = sig; NUMS.forEach((n, i) => { const [s, y] = slotOf(i), on = !(S.key === n || booked(n, d)); _m.makeRotationY(F.A.yaw).setPosition(at(s, y, 6.375)); if (!on) _m.scale(new THREE.Vector3(0, 0, 0)); KEYS.setMatrixAt(i, _m); }); KEYS.instanceMatrix.needsUpdate = true; }
  const night = () => DAY.D.min < 600 ? DAY.D.day - 1 : DAY.D.day;            // the night a room is let for (before ten in the morning last night's guests are still in)

  // ------------------------------------------------ the desk
  const day2 = d => { const t = dateOf(d); return `${two(t.d)}/${two(t.m)}`; }, bag = (n, from, p, x) => SHOP.S.bag.push({ n, from, p, ...x }), pay = v => { if (v > SHOP.S.wallet + 1e-9) { SHOP.S.note = 'Pas assez d’argent'; return false; } SHOP.S.wallet = Math.round((SHOP.S.wallet - v) * 100) / 100; o.coin?.(); return true; };
  function giveBack(quiet) { const k = S.key; S.key = null; const i = SHOP.S.bag.findIndex(b => b.n === 'CLE DE CHAMBRE'); if (i >= 0) SHOP.S.bag.splice(i, 1); const I = o.ITEMS; if (I) { if (I.S.held?.n === 'CLE DE CHAMBRE') I.hold(null, true); for (const w of I.S.put.filter(w => w.it.n === 'CLE DE CHAMBRE')) I.lift(w); } if (!quiet) say(`Key of room ${k} handed in`); }
  function take(n) { const q = ROOMS[n]; if (S.key) return 'You already have a room'; if (!pay(q.p)) return `Not enough money (the cash machine is across the lane)`;
    const d = DAY.D.min < 300 ? DAY.D.day - 1 : DAY.D.day; S.key = n; S.from = now(); S.until = (d + 1) * 1440 + 720; bag('CLE DE CHAMBRE', 'Hôtel du Val', q.p, { num: n }); SHOP.close(); o.saved?.(); return `Key of room ${n} · ${['', 'first', 'second', 'third', 'top'][+n[0]]} floor, the stair is behind the lobby · until noon on ${day2(d + 1)}`; }
  // breakfast: paid at the desk, served at the tables on the first floor that morning (tableservice.mjs; without it, each thing at its price)
  const brkDay = () => DAY.D.min < 600 ? DAY.D.day : DAY.D.day + 1, breakfast = { n: 'Petit-déjeuner', p: 11.5, act() { const d = brkDay(); if (S.brk >= d) return `Breakfast is paid for ${day2(d)}: first floor, from 07:00 to 10:30`; if (!pay(11.5)) return 'Not enough money'; S.brk = d; SHOP.S.note = 'Bon appétit !'; o.saved?.(); return `Breakfast on ${day2(d)}, 07:00 to 10:30: sit down at a table on the first floor`; } };
  const PD = SHOP.SH.petitdej, carte = P.SHOPS.petitdej.list.map(([n, p]) => ({ n, p: +p.replace(',', '.') })); PD.rows = () => S.brk === DAY.D.day ? carte.map(q => ({ n: q.n, p: 0, t: 'compris' })) : carte; PD.sub = () => S.brk === DAY.D.day ? 'Compris: servez-vous à volonté' : 'À la carte · formule 11,50 € à la réception'; { const g = new THREE.Object3D(); g.position.set(0, -999, 0); SHOP.keepers.petitdej = { g, sh: PD }; }
  const DESK = SHOP.SH.hotel; Object.assign(DESK, { pass: valid, what: 'a room for the night', foot: 'choose · take · close', sub: () => valid() ? `Votre chambre: ${S.key} · clé jusqu’au ${day2(Math.floor(S.until / 1440))} à midi` : `Chambres libres ce soir, ${day2(DAY.D.min < 300 ? DAY.D.day - 1 : DAY.D.day)} · départ avant midi`,
    rows() { if (valid()) { const n = S.key, free = !booked(n, Math.floor(S.until / 1440)); return [breakfast, { n: `Une nuit de plus (chambre ${n})`, p: ROOMS[n].p, t: free ? undefined : 'complet', act() { if (!free) return `Room ${n} is taken the next night`; if (!pay(ROOMS[n].p)) return 'Not enough money'; S.until += 1440; return `Room ${n} is yours one more night`; } }, { n: 'Rendre la clé', t: '', act() { giveBack(); SHOP.S.note = 'Bonne route !'; return `Key of room ${n} handed in`; } }]; }
      const d = DAY.D.min < 300 ? DAY.D.day - 1 : DAY.D.day; return [...NUMS.slice().sort((a, b) => booked(a, d) - booked(b, d) || ROOMS[a].p - ROOMS[b].p).map(n => booked(n, d) ? { n: ROOMS[n].n, t: 'complet', act: () => `Room ${n} is taken tonight` } : { n: ROOMS[n].n, p: ROOMS[n].p, act: () => take(n) }), breakfast]; } });

  // ------------------------------------------------ the bank: the account, the counter, the machine in the wall
  const stamp = () => { const t = dateOf(DAY.D.day); return `${two(t.d)}/${two(t.m)}/${String(t.y).slice(2)} ${two(Math.floor(DAY.D.min / 60))}:${two(Math.floor(DAY.D.min % 60))}`; };
  function draw(v, machine) { if (v > S.acct + 1e-9) { SHOP.S.note = 'Solde insuffisant'; if (machine) { screen('no'); S.shows = 3; } return 'Not enough in the account'; } if (machine) { if (S.outDay !== DAY.D.day) { S.outDay = DAY.D.day; S.out = 0; } if (S.out + v > LIMIT) { SHOP.S.note = 'Plafond du jour atteint'; screen('no'); S.shows = 3; return `Daily limit: ${LIMIT} euros`; } S.out += v; }
    S.acct = Math.round((S.acct - v) * 100) / 100; SHOP.S.wallet = Math.round((SHOP.S.wallet + v) * 100) / 100; bag('RECU', 'Caisse du Val', v); SHOP.S.note = 'Prenez vos billets'; if (machine) { screen('out', v); S.shows = 6; } o.coin?.(); o.saved?.(); return `CAISSE DU VAL · ${stamp()} · Retrait ${EURO(v)} · Solde ${EURO(S.acct)}`; }
  function putIn(v) { if (v > SHOP.S.wallet + 1e-9) { SHOP.S.note = 'Pas assez d’argent'; return 'Not enough money in your wallet'; } SHOP.S.wallet = Math.round((SHOP.S.wallet - v) * 100) / 100; S.acct = Math.round((S.acct + v) * 100) / 100; bag('RECU', 'Caisse du Val', v); SHOP.S.note = 'Merci !'; o.saved?.(); return `CAISSE DU VAL · ${stamp()} · Versement ${EURO(v)} · Solde ${EURO(S.acct)}`; }
  const out = (v, m) => ({ n: `Retrait ${v} €`, t: 'withdraw', act: () => draw(v, m) }), slip = { n: 'Relevé de compte', t: 'statement', act() { bag('RECU', 'Caisse du Val', S.acct); SHOP.S.note = 'Votre relevé'; return `CAISSE DU VAL · ${stamp()} · Solde ${EURO(S.acct)}`; } }, sub = () => 'Compte 0412 · solde ' + EURO(S.acct);
  Object.assign(SHOP.SH.banque, { what: 'your account', sub, foot: 'choose · confirm · close', rows: () => [...[20, 50, 100, 200].map(v => out(v, false)), ...[20, 50].map(v => ({ n: `Versement ${v} €`, t: 'pay in', act: () => putIn(v) })), slip] });
  SHOP.SH.atm = { id: 'atm', free: true, title: 'Distributeur · Caisse du Val', keeper: '', hours: [[0, 24]], always: true, list: [], sub, foot: 'choose · confirm · close', own: () => scrInView(), rows: () => ATMROWS() };
  const slipM = { ...slip, act() { screen('slip'); S.shows = 3; return slip.act(); } }, xr = () => renderer.xr.isPresenting, ATMROWS = () => [...[20, 50, 100].map(v => out(v, true)), slipM, { n: 'Rendre la carte', t: 'end', act() { SHOP.close(); return 'Card returned'; } }];
  // the machine's own screen, and the notes in its shutter for a few seconds
  const SC = document.createElement('canvas'); SC.width = 256; SC.height = 192; const sc = SC.getContext('2d'), ST = new THREE.CanvasTexture(SC); ST.colorSpace = THREE.SRGBColorSpace; let scr = '';
  // idle, the menu (the rows of the 'atm' panel, drawn here instead of on the panel), the money, a refusal
  function screen(k, v) {
    const key = k + (v ?? ''); if (key === scr) return; scr = key; const T2 = (t, y, px, c, x = 128, al = 'center') => { sc.fillStyle = c; sc.font = `bold ${px}px sans-serif`; sc.textAlign = al; sc.fillText(t, x, y, 236); };
    sc.fillStyle = '#123a5a'; sc.fillRect(0, 0, 256, 192); sc.fillStyle = '#1d5a4a'; sc.fillRect(0, 0, 256, 30); T2('CAISSE DU VAL', 22, 19, '#f0e6c4');
    if (k === 'menu') { T2(`Solde ${EURO(S.acct)}`, 48, 14, '#9ab8c8'); ATMROWS().forEach((r, i) => { const y = 54 + i * 25, on = i === v; if (on) { sc.fillStyle = '#d8b04c'; sc.fillRect(8, y, 240, 23); } T2(r.n, y + 18, 18, on ? '#14202a' : '#ffffff', 18, 'left'); T2(on ? xr() ? 'trigger' : touch ? 'BUY' : 'E' : '', y + 17, 14, '#14202a', 238, 'right'); }); T2(xr() ? 'stick: choose · grip: card back' : touch ? 'arrows: choose · CLOSE' : 'W S: choose · Q: card back', 188, 11, '#9ab8c8'); }
    else { const L = { idle: ['Bienvenue', 'Insérez votre carte', 'Insert your card'], out: ['Prenez vos billets', EURO(v ?? 0), 'Take your cash'], slip: ['Votre relevé', EURO(S.acct), 'Your balance'], no: ['Désolé', 'Opération refusée', 'Not possible'] }[k]; T2(L[0], 80, 25, '#ffffff'); T2(L[1], 118, 21, '#cfe4f0'); T2(L[2], 150, 19, '#9ab8c8'); sc.fillStyle = '#3a6a8a'; for (const x of [4, 242]) for (const y of [62, 100, 138]) sc.fillRect(x, y, 10, 12); }
    ST.needsUpdate = true; } screen('idle');
  const A = F.atm, sm = new THREE.Mesh(new THREE.PlaneGeometry(0.44, 0.33), new THREE.MeshBasicMaterial({ map: ST })); sm.applyMatrix4(F.mat(A.F.at(A.s + 0.08, A.y + 0.98, 0.0695), A.F.yaw)); scene.add(sm);
  const notes = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.008, 0.07), [0x7a9ab0, 0x7a9ab0, 0xb8a878, 0x7a9ab0, 0xa8c0cc, 0x7a9ab0].map(c => new THREE.MeshLambertMaterial({ color: c }))); notes.applyMatrix4(F.mat(A.F.at(A.s + 0.02, A.y + 0.22, 0.105), A.F.yaw)); notes.visible = false; scene.add(notes);
  const _sv = new THREE.Vector3(), scrInView = () => { const f = look(), e = camera.matrixWorld.elements; _sv.copy(sm.position).set(sm.position.x - e[12], sm.position.y - e[13], sm.position.z - e[14]).normalize(); return _sv.dot(f) > 0.9; };      // looking elsewhere: the ordinary panel
  const ATM = A.F.at(A.s, 0, 0.75), nearAtm = () => { const dx = PL.pos.x - ATM.x, dz = PL.pos.z - ATM.z; if (Math.hypot(dx, dz) > 0.95 || Math.abs(PL.pos.y) > 0.8 || toB(PL.pos) > 0.05) return false; const f = look(); return renderer.xr.isPresenting || -(f.x * A.F.n[0] + f.z * A.F.n[1]) / (Math.hypot(f.x, f.z) || 1) > 0.5; }, toB = p => -((p.x - A.F.o[0]) * A.F.n[0] + (p.z - A.F.o[1]) * A.F.n[1]);

  // ------------------------------------------------ sleeping
  const VEIL = new THREE.Mesh(new THREE.PlaneGeometry(6, 6), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false })); VEIL.position.z = -0.4; VEIL.renderOrder = 998; VEIL.visible = false; VEIL.frustumCulled = false; camera.add(VEIL);
  const myBed = () => { const h = SEATS.pick(); if (!h || !h.strong || h.s.kind !== 'bed') return null; const R = roomOf(PL.pos); return R && R.num === S.key && valid() || o.home?.() ? h : null; };
  let bed = null;
  function sleep(to, what) { if (!o.home?.() && to[0] * 1440 + to[1] > S.until) return 'Your room is yours until noon: pay one more night at the desk first'; SHOP.close(); S.to = to; S.what = what; S.asleep = 1; S.t = 0; VEIL.visible = true; return ''; }
  SHOP.SH.lit = { id: 'lit', free: true, title: 'Le lit', keeper: '', hours: [[0, 24]], always: true, list: [], sub: () => `It is ${two(Math.floor(DAY.D.min / 60))}:${two(Math.floor(DAY.D.min % 60))}`, foot: 'choose · do · close', rows: () => { const t = DAY.D.min < 420, soon = DAY.D.min < 360 || DAY.D.min > 1080; return [{ n: 'Sleep until 07:00' + (t ? '' : ' tomorrow'), t: '', act: () => sleep([DAY.D.day + (t ? 0 : 1), 420], 'Good morning') }, { n: 'Nap for two hours', t: '', act: () => sleep([DAY.D.day + (DAY.D.min + 120 >= 1440 ? 1 : 0), (DAY.D.min + 120) % 1440], 'After a nap') }, { n: 'Sit on the edge of the bed', t: '', act() { SHOP.close(); if (bed) { const h = SEATS.pick(); if (h) SEATS.sit(h); } return ''; } }]; } };
  function stepSleep(dt) { if (!S.asleep) return; S.t += Math.min(dt, 0.1); const m = VEIL.material; if (S.asleep === 1) { m.opacity = Math.min(1, S.t / 1.3); if (S.t > 1.7) { S.asleep = 2; S.t = 0; DAY.goto(S.to[0], S.to[1]); o.arrived?.(); } } else { m.opacity = S.t < 0.6 ? 1 : Math.max(0, 1 - (S.t - 0.6) / 2); if (S.t > 0.6 && S.to) { S.to = null; say(`${S.what} · ${DAY.label()}`); o.saved?.(); } if (S.t > 2.7) { S.asleep = 0; VEIL.visible = false; } } }

  // ------------------------------------------------ E, the word beside a thing, every frame
  function use() {
    if (S.asleep) return true; if (PL.sit) return false;
    if (nearAtm()) { S.shows = 0; notes.visible = false; SHOP.openPanel('atm'); screen('menu', 0); o.hush?.(); return true; }
    if ((bed = myBed())) { SHOP.openPanel('lit'); o.hush?.(); return true; }
    const D = nearDoor(); if (D) { if (D.want) { D.want = 0; return true; } if (mine(D) || inR(D)) { D.want = 1; D.away = 0; return true; } say(D.id === 'P' ? 'Privé: locked' : `Room ${D.id}: locked${S.key ? ` · your key is for ${S.key}` : ' · ask for a key at the desk'}`); return true; }
    return false;
  }
  const kk = SHOP.keepers.kiosque, shutKiosk = () => !!kk && !kk.g.visible && Math.hypot(PL.pos.x - kk.stall.x, PL.pos.z - kk.stall.z - kk.stall.face * 0.5) < 1.6 && Math.abs(PL.pos.y - kk.g.position.y) < 1;
  function prompt() { const D = nearDoor(), ks = shutKiosk(), k = nearAtm() ? 'atm' : ks ? 'ks' : D ? D.id + (D.want ? '+' : '') : (S.pt = (S.pt ?? 0) + 1) % 8 ? S.bedNear ?? null : S.bedNear = H.S.inside || o.home?.() ? myBed() ? 'bed' : null : null; if (k !== S.near) { S.near = k; if (k === 'atm') say('Cash machine · Caisse du Val (E: use it)'); else if (k === 'ks') say(SHOP.closedMsg('kiosque', DAY.week())); else if (k === 'bed') say('Your bed (E: sleep, nap or sit)'); else if (D) say(name(D) + (mine(D) || inR(D) ? D.want ? ' (E: shut the door)' : ' (E: open the door)' : ': locked')); } return !!k; }
  const hall = new THREE.Color(), warm = new THREE.Color(1, 0.8, 0.56); let tick = 0;
  function update(dt) {
    stepSleep(dt); stepDoors(dt); const n = DAY.night(); F.night(o.lampsOn ? o.lampsOn() : n); KIO?.update(!!SHOP.keepers.kiosque?.g.visible, n);
    if (S.shows > 0) { S.shows -= dt; notes.visible = S.shows < 5.6 && scr.startsWith('out'); if (S.shows <= 0 || SHOP.S.open === 'atm' && S.sel !== SHOP.S.sel || !SHOP.S.open && S.shows < 3) { S.shows = 0; notes.visible = false; } } else if (SHOP.S.open === 'atm') screen('menu', S.sel = SHOP.S.sel); else if (scr !== 'idle') screen('idle');
    hall.copy(UP.G.uAmb.value).multiplyScalar(0.9); LIGHT.color.set(1, 1, 1).multiply(warm).multiplyScalar(0.36).add(hall); if (++tick % 20 === 0) { const near = Math.hypot(PL.pos.x - F.A.o[0], PL.pos.z - F.A.o[1]) < 45; KEYS.visible = S.plates.visible = near || Math.hypot(PL.pos.x - F.B.o[0], PL.pos.z - F.B.o[1]) < 45; if (near) hang(); if (S.key && !valid() && !(roomOf(PL.pos)?.num === S.key)) { const k = S.key; giveBack(true); say(`It is past noon: the key of room ${k} goes back on its hook`); } }
  }
  LOB.color.set(0.78, 0.72, 0.62);
  return { S, update, use, prompt, doors, rooms, valid, F, KIO, mats: [...(KIO?.mats ?? [])], save: () => ({ key: S.key, from: S.from, until: S.until, acct: S.acct, out: S.out, outDay: S.outDay, brk: S.brk }),
    load(q) { if (!q || typeof q !== 'object') return; if (ROOMS[q.key] && Number.isFinite(q.until)) { S.key = String(q.key); S.until = q.until; S.from = Number.isFinite(q.from) ? q.from : 0; } if (Number.isFinite(q.acct)) S.acct = Math.max(0, q.acct); if (Number.isFinite(q.out)) { S.out = q.out; S.outDay = q.outDay | 0; } if (Number.isFinite(q.brk)) S.brk = q.brk; } };
}
