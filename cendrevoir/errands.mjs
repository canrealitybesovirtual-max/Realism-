// Cendrevoir: small things to do, played (the plan and its texts: errandplan.mjs, the book: notebook.mjs).
// - Notes: a slip of paper with a drawing pin on a front door (a child of its leaf, so it swings), a slip under the mairie's
//   notice board, chalk on the slate inside your flat's door; behind each an envelope with the money. E in front of one
//   reads it into the notebook; the thing put down where it is wanted (useitems.mjs) makes the envelope yours. What you
//   leave is taken in once you have gone. Library books and letters wait on the doorstep as things you pick up.
// - Twelve old postcards lie about the town and up the hill (errandplan.mjs CARDS; pictures: postcards-data.mjs, taken in
//   the game and loaded a little after the start); ten leaves for the herbarium are taken under their trees.
// - The yellow letter boxes: a postcard written (bag: Write) goes in with a stamp; the answer lies inside your flat's door
//   with the next post. Old pieces from the antiques shop stand in the flat.
// No timers, no failure, no markers. Saved as `book` in cdv.save.v1.
import { dayErrands, homesOf, atTarget, wants, CARDS, LEAVES, PLACES, PIECES, STAMPS, LETTER, BOOKBACK, replyDay, replyOf, MAILMIN } from './errandplan.mjs';
import { makeNotebook, paintNote, paintSlate, paintCard, dayName } from './notebook.mjs';
import { LEAF, dateOf } from './season.mjs';
import { title } from './goods.mjs';
import { buildPieces } from './flatpieces.mjs';

const SPEC = { chene: 'oak', platane: 'plane', tilleul: 'lime', marronnier: 'chestnut' };
export function makeErrands(THREE, o) {
  const { scene, camera, renderer, P, T, M, PL, XR, SHOP, ITEMS, DAY, LEAVES: DOORS, say, groundAt } = o, homes = homesOf(P, T), xrOn = () => renderer.xr.isPresenting;
  const S = { taken: [], shut: [], n: 0, cards: [], leaves: [], when: {}, places: [], stamps: {}, posted: [], mail: [], sent: 0, pieces: [], got: 0 }; let today = [], day = -1, dirty = true;
  const key = e => e.id, stOf = e => S.taken.find(t => t.id === e.id)?.st ?? (S.shut.includes(e.id) ? 'paid' : 'new'), changed = () => { NB.draw(); o.saved?.(); };
  const roomAt = (x, y, z) => T.interiors.find(I => x > I.rect[0] && x < I.rect[2] && z > I.rect[1] && z < I.rect[3] && Math.abs(y - (I.floor ?? 0)) < 2.4)?.id ?? null;
  const stamp = id => { if (S.stamps[id] !== undefined) return ''; S.stamps[id] = DAY.D.day; return ` · a new stamp in your notebook: ${STAMPS.find(s => s.id === id).mid.replace('|', ' ').toLowerCase()}`; };

  // ------------------------------------------------ what the notebook asks for
  const IMG = []; const TITLE = { fleuriste: 'the florist', pharmacie: 'the pharmacy' }, whereTo = e => {
    const to = e.to.post ? 'to a yellow letter box' : 'to ' + e.to.name; if (ITEMS.bag().some(it => wants(e, it) && !it.b)) return 'in your bag, ' + to; if (!e.shop) return 'it is on the step, ' + to;
    const shut = SHOP.litNow(e.shop, DAY.week()) ? '' : ` (${SHOP.closedMsg(e.shop, DAY.week()).split(' · ').pop()})`; return `from ${TITLE[e.shop] ?? SHOP.SH[e.shop]?.title ?? ''}${shut}, ${to}`; };
  const G = { S, whereTo, img: i => IMG[i], changed, open: () => S.taken.filter(e => e.st !== 'paid'), reply: m => replyOf(m), back: e => giveBack(e), blank: () => ITEMS.bag().find(it => !it.k && it.n === 'CARTE POSTALE'),
    hints() { const L = []; for (const e of today) if (stOf(e) === 'new') { const t = e.kind === 'slate' ? 'Something is chalked on the slate in your flat.' : e.kind === 'board' ? 'The mairie has pinned up a slip by its notice board.' : `There is a note on a door in ${e.h.way}.`; if (!L.includes(t)) L.push(t); } if (mailIn().length) L.push('The post has come: something lies behind your flat’s door.'); return L; },
    write(to, l) { const it = this.blank(); if (!it) return 'No blank postcard in your bag'; it.k = '~card'; it.w = { to, l }; it.t = 'Postcard to ' + { mamie: 'Mamie Odette', paul: 'Paul', lise: 'Tante Lise', clara: 'Clara' }[to]; ITEMS.hold(it, true); o.saved?.(); return `${it.t}: written · ${stampOf() ? 'now a yellow letter box' : 'it needs a stamp (tabac, kiosk, La Poste)'}`; } };
  const NB = makeNotebook(THREE, camera, { G, DAY, euro: SHOP.euro, touch: o.touch, xrOn, say, closed: o.closed });

  // ------------------------------------------------ paper in the town: one atlas for the notes on show (8), one for the envelopes
  const CW = 256, CH = 312, nc = document.createElement('canvas'); nc.width = CW * 4; nc.height = CH * 2; const ng = nc.getContext('2d'), ntex = new THREE.CanvasTexture(nc); ntex.colorSpace = THREE.SRGBColorSpace; ntex.anisotropy = 4;
  const ec = document.createElement('canvas'); ec.width = 256; ec.height = 176; { const g = ec.getContext('2d'); g.fillStyle = '#ece3cc'; g.fillRect(0, 0, 256, 176); g.strokeStyle = 'rgba(120,100,70,0.55)'; g.lineWidth = 2; g.strokeRect(2, 2, 252, 172); g.beginPath(); g.moveTo(2, 2); g.lineTo(128, 96); g.lineTo(254, 2); g.stroke(); g.fillStyle = 'rgba(120,100,70,0.08)'; g.beginPath(); g.moveTo(2, 2); g.lineTo(128, 96); g.lineTo(254, 2); g.fill(); g.fillStyle = '#27314e'; g.font = "34px 'Segoe Script', 'Bradley Hand', Georgia, cursive"; g.textAlign = 'center'; g.fillText('Merci !', 128, 146); }
  const etex = new THREE.CanvasTexture(ec); etex.colorSpace = THREE.SRGBColorSpace; etex.anisotropy = 4;
  const noteM = new THREE.MeshLambertMaterial({ map: ntex, side: THREE.DoubleSide }), envM = new THREE.MeshLambertMaterial({ map: etex, side: THREE.DoubleSide }), pinM = new THREE.MeshPhongMaterial({ color: 0xb08a3a, shininess: 60 });
  const noteG = [...Array(8)].map((_, i) => { const g = new THREE.PlaneGeometry(0.16, 0.195, 1, 4), u = g.attributes.uv, p = g.attributes.position; for (let k = 0; k < u.count; k++) { u.setXY(k, ((i % 4) + u.getX(k)) / 4, 1 - (Math.floor(i / 4) + 1 - u.getY(k)) / 2); const y = 0.0975 - p.getY(k); p.setZ(k, y * y * 0.32); } g.computeVertexNormals(); return g; });   // the lower edge curls off the door
  const envG = new THREE.PlaneGeometry(0.162, 0.114), pinG = new THREE.SphereGeometry(0.006, 7, 5);
  const sites = [];                                                    // { e, g, at: world, n, st }
  const mairie = (T.houseDoors ?? []).find(d => d.id === 'marche-e.9'), bs = mairie ? mairie.s1 + 0.57 : 0;
  function hang(e, i) {
    const g = new THREE.Group(), note = new THREE.Mesh(noteG[i], noteM), env = new THREE.Mesh(envG, envM), pin = new THREE.Mesh(pinG, pinM), t = ((e.look % 11) - 5) * 0.014; note.rotation.z = t; note.position.z = 0.004; env.position.set(0.012, -0.075, 0.002); env.rotation.z = -t * 0.6; pin.position.set(0, 0.088, 0.008); g.add(note, env, pin); const s = { e, g, note, env, pin, cell: i, at: new THREE.Vector3(), n: new THREE.Vector3() };
    if (e.h) { const D = DOORS.find(q => q.L.door === e.h.door); if (!D) return null; const L = D.L, zx = Math.sin(D.base), zz = Math.cos(D.base), out = zx * L.inward[0] + zz * L.inward[1] > 0 ? -1 : 1; g.position.set(D.w / 2, 1.34, out * 0.0245); if (out < 0) g.rotation.y = Math.PI; D.g.add(g); s.D = D; }
    else if (e.kind === 'board') { const d = mairie; g.position.set(d.o[0] + d.r[0] * bs + d.n[0] * 0.012, d.y + 0.9, d.o[1] + d.r[1] * bs + d.n[1] * 0.012); g.rotation.y = Math.atan2(d.n[0], d.n[1]); g.scale.setScalar(1.15); scene.add(g); }   // on the pier under the notice board
    else { g.position.set(-0.06, -0.2, 0.004); note.visible = pin.visible = false; env.position.set(0, 0, 0); SL.g.add(g); s.slate = 1; }
    return s;
  }
  // ------------------------------------------------ the slate by your door
  const HOME = T.interiors.find(I => I.id === 'home'), roomM = o.SHOPLIT.find(l => l.id === 'home' && l.base === M.i_plain)?.m ?? M.i_plain, SL = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 320; const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; const m = new THREE.MeshBasicMaterial({ map: t }), g = new THREE.Group(), w = new THREE.MeshBasicMaterial({ color: 0x5f4528 }), b = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.425, 0.018), [w, w, w, w, m, w]); g.add(b); g.position.set(HOME.leaf.hinge[0] - 2.02, HOME.floor + 1.52, HOME.front[1] - 0.332); g.rotation.y = Math.PI; scene.add(g); return { g, m, w, t, c, k: '' }; })();
  function chalk() { const e = [...today, ...S.taken].find(q => q.kind === 'slate' && stOf(q) !== 'paid'), k = e?.id ?? '-'; if (k === SL.k) return; SL.k = k; paintSlate(SL.c.getContext('2d'), e ?? null, 0, 0, 256, 320); SL.t.needsUpdate = true; }

  // ------------------------------------------------ a day: its notes go up, what was promised stays up
  const uidOf = () => ITEMS.S.uid++;
  function newDay() {
    day = DAY.D.day; const busy = new Set(S.taken.map(e => e.h?.door ?? e.kind)); S.shut = S.shut.filter(id => Math.abs(+id.split(':')[0] - day) < 3);
    today = dayErrands(day, P, homes).filter(e => !S.shut.includes(e.id) && !S.taken.some(t => t.id === e.id) && !busy.has(e.h?.door ?? e.kind));
    for (const s of sites) s.g.removeFromParent(); sites.length = 0; let i = 0; for (const e of [...S.taken.filter(e => e.st === 'done'), ...S.taken.filter(e => e.st !== 'done'), ...today]) { if (i >= 8) break; const s = hang(e, i); if (s) { sites.push(s); i++; } }
    ng.clearRect(0, 0, nc.width, nc.height); for (const s of sites) if (!s.slate) paintNote(ng, s.e, (s.cell % 4) * CW, Math.floor(s.cell / 4) * CH, CW, CH); ntex.needsUpdate = true; chalk(); show();
    // things of notes nobody took go in again; today's wait on their steps
    const live = new Set([...S.taken, ...today].map(key)); for (const w of [...ITEMS.S.put]) { const it = w.it; if (it.er && !live.has(it.er) || it.tk !== undefined && gone(w)) ITEMS.lift(w); }
    for (const e of [...S.taken, ...today]) if ((e.kind === 'book' || e.kind === 'letter') && e.st !== 'done') { const has = ITEMS.bag().some(it => it.er === e.id) || ITEMS.S.put.some(w => w.it.er === e.id); if (has) continue;
      const h = e.h, sd = e.look % 2 ? 1 : -1, x = h.at[0] + h.n[0] * 0.2 + h.r[0] * sd * 0.27, z = h.at[1] + h.n[1] * 0.2 + h.r[1] * sd * 0.27, y = groundAt(x, z); const w = { it: { ...(e.kind === 'book' ? BOOKBACK : { ...LETTER, t: 'Letter to post, from ' + e.who, from: e.addr }), er: e.id, i: uidOf(), d: day }, at: [+x.toFixed(3), +(y + 0.002).toFixed(3), +z.toFixed(3)], yaw: +(Math.atan2(h.n[0], h.n[1]) + (e.look % 9 - 4) * 0.09).toFixed(3), t: DAY.D.day * 1440 + DAY.D.min }; ITEMS.S.put.push(w); ITEMS.stood(w); }
    NB.draw();
  }
  // a promise handed back: the note hangs again if it is today's, what came with it goes in
  function giveBack(e) { S.taken = S.taken.filter(t => t.id !== e.id); const B = ITEMS.bag(); for (const it of B.filter(q => q.er === e.id)) spend(it); for (const w of [...ITEMS.S.put]) if (w.it.er === e.id) ITEMS.lift(w); newDay(); changed(); }
  const gone = w => w.it.tk !== day && (w.it.fl2 ? day - w.it.tk > 3 || day < w.it.tk : true);
  function show() { for (const s of sites) { const st = stOf(s.e); s.note.visible = s.pin.visible = !s.slate && (st === 'new' || st === 'taken'); s.env.visible = st !== 'paid'; if (s.slate) s.env.visible = st === 'done'; else if (st === 'done') s.env.position.y = 0.02; } chalk(); }

  // ------------------------------------------------ old postcards lying about
  const ac = document.createElement('canvas'); ac.width = 1024; ac.height = 660; const atex = new THREE.CanvasTexture(ac); atex.colorSpace = THREE.SRGBColorSpace; atex.anisotropy = 4; const cardM = new THREE.MeshLambertMaterial({ map: atex, side: THREE.DoubleSide, emissive: 0xffffff, emissiveMap: atex, emissiveIntensity: 0.05 }), CARD = [];
  const paintAtlas = () => { const g = ac.getContext('2d'); CARDS.forEach((c, i) => paintCard(g, i, IMG[i], (i % 4) * 256, Math.floor(i / 4) * 220, 256, 165)); atex.needsUpdate = true; };
  CARDS.forEach((c, i) => { const g = new THREE.PlaneGeometry(0.14, 0.09), u = g.attributes.uv; for (let k = 0; k < 4; k++) u.setXY(k, ((i % 4) + u.getX(k)) / 4, 1 - (Math.floor(i / 4) * 220 + (1 - u.getY(k)) * 165) / 660); if (c.up) g.rotateX(-0.28); else g.rotateX(-Math.PI / 2 + (c.tip ?? 0));   // flat, or on the tilt of what it lies on
    g.rotateY(c.yaw); const m = new THREE.Mesh(g, cardM); m.position.set(...c.p); m.visible = false; scene.add(m); CARD.push(m); });
  paintAtlas(); setTimeout(() => import('./postcards-data.mjs').then(({ SHOTS }) => { let n = 0; SHOTS.forEach((s, i) => { const im = new Image(); im.onload = () => { IMG[i] = im; if (++n === SHOTS.length) { paintAtlas(); NB.draw(); } }; im.src = s; }); }).catch(() => { }), 2500);

  // ------------------------------------------------ the post: two yellow boxes, your letter plate
  const BOXES = [[P.FURNITURE.postbox[0], P.FURNITURE.postbox[1], 0]], pw = P.DOORS.find(d => d.id === 'poste'); if (pw) BOXES.push([pw.p[0] + pw.n[1] * 1.15, pw.p[1] - pw.n[0] * 1.15, 0]);   // (furniture.mjs hangs the second one there)
  const nearBox = () => BOXES.some(b => Math.hypot(b[0] - PL.pos.x, b[1] - PL.pos.z) < 1.35 && Math.abs(PL.pos.y - b[2]) < 0.8 && facing(b[0], b[1], 0.5));
  const facing = (x, z, k) => { aim(); const dx = x - _o.x, dz = z - _o.z, l = Math.hypot(dx, dz) || 1, q = Math.hypot(_d.x, _d.z) || 1; return (dx * _d.x + dz * _d.z) / l / q > k; };
  const STAMPED = ['TIMBRE', 'LETTRE VERTE', 'LETTRE', 'INTERNATIONAL', 'CARNET X12'], stampOf = () => ITEMS.bag().find(it => !it.k && STAMPED.includes(it.n)), written = () => ITEMS.S.held?.k === '~card' ? ITEMS.S.held : ITEMS.bag().find(it => it.k === '~card'), lettered = () => ITEMS.bag().find(it => it.k === '~letter' && it.er);
  const spend = it => { const B = ITEMS.bag(), i = B.indexOf(it); if (ITEMS.S.held === it) ITEMS.hold(null, true); if (i >= 0) B.splice(i, 1); };
  function post() {
    const l = lettered(); if (l) { spend(l); const e = S.taken.find(q => q.id === l.er) ?? take(today.find(q => q.id === l.er)); if (e) finish(e); else say('Posted'); return; }
    const c = written(); if (c) { const s = stampOf(); if (!s) { say('It needs a stamp: the tabac, the kiosk or La Poste'); return; } if (s.n === 'CARNET X12' && (s.u = (s.u ?? 12) - 1) > 0) void 0; else spend(s); spend(c); S.sent++; S.posted.push({ to: c.w.to, l: c.w.l, d: day, on: replyDay(day) }); say('Posted · the answer comes to your flat, ' + dayName(replyDay(day))); changed(); return; }
    if (G.blank()) { NB.write(xrOn()); return; } say('La Poste, collection at 15:30 · nothing of yours to post');
  }
  const mailIn = () => S.posted.filter(m => m.on < day || m.on === day && DAY.D.min >= MAILMIN), MAT = [HOME.leaf.hinge[0] - 0.52, HOME.floor + 0.006, HOME.front[1] - 0.62], mailB = new THREE.Mesh(envG.clone().rotateX(-Math.PI / 2).rotateY(0.5), new THREE.MeshBasicMaterial({ map: etex, side: THREE.DoubleSide })); mailB.position.set(...MAT); mailB.visible = false; scene.add(mailB);
  function letters() { const L = mailIn(); let cash = 0; for (const m of L) { S.posted.splice(S.posted.indexOf(m), 1); const r = { to: m.to, l: m.l, d: m.d, on: m.on }; S.mail.push(r); cash += replyOf(r).note; } if (S.mail.length > 60) S.mail.splice(0, S.mail.length - 60); if (cash) SHOP.S.wallet = Math.round((SHOP.S.wallet + cash) * 100) / 100; const m = S.mail[S.mail.length - 1]; m.read = 1; const t = stamp('courrier'); NB.show({ mail: m }); NB.say = (L.length > 1 ? `${L.length} letters · in the notebook under Courrier` : 'Kept in the notebook, under Courrier') + (cash ? ' · 10 € in the wallet' : '') + t; changed(); }

  // ------------------------------------------------ leaves for the herbarium: where each grows
  const SPOT = []; { const kindOf = { plane: 'platane', lime: 'tilleul', chestnut: 'marronnier', oak: 'chene', pine: 'sapin' }; for (const t of P.TREES) if (kindOf[t.kind]) SPOT.push([kindOf[t.kind], t.p[0], t.p[1], 1.5]);
    for (const [x0, z0, x1, z1] of P.PARTERRE.beds) for (let x = x0; x <= x1; x += 1.4) for (const z of [z0, z1]) SPOT.push(['buis', x, z, 1.1]); for (const [x, sd, w] of o.ivy ?? []) SPOT.push(['lierre', x, sd * 8.5, 0.9 + w / 2, P.CANAL.yWharf]); for (const sd of [-1, 1]) for (let x = -116; x < -106; x += 1.2) SPOT.push(['roseau', x, sd * (P.CANAL.water + 0.3), 1.6, P.CANAL.yWharf]);
    for (const t of o.land?.trees ?? []) if (t.kind === 'poplar') SPOT.push(['peuplier', t.x, t.z, 2.2]); for (const v of o.land?.vines ?? []) { const x = v.x ?? v[0], z = v.z ?? v[2] ?? v[1]; if (Number.isFinite(x) && Number.isFinite(z)) SPOT.push(['vigne', x, z, 2.6]); } }
  let leafAt = null;
  function nearLeaf() { let b = null, bd = 9; for (const s of SPOT) { const dx = s[1] - PL.pos.x, dz = s[2] - PL.pos.z; if (Math.abs(dx) > 3 || Math.abs(dz) > 3) continue; const d = Math.hypot(dx, dz); if (d > s[3] || d >= bd || S.leaves.includes(s[0]) || s[4] !== undefined && Math.abs(PL.pos.y - s[4]) > 0.6 || s[0] === 'buis' && PL.pos.y < 8) continue; bd = d; b = s; } return b && !facing(b[1], b[2], 0.35) && bd > 0.5 ? null : b; }
  const bare = id => { const s = SPEC[id]; const { sd } = dateOf(DAY.D.day); if (s) return LEAF[s](sd) < 0.04 && !(sd > 280 && sd < 350); return (id === 'vigne' || id === 'peuplier') && (sd < 108 || sd > 340); };
  function pluck(s) { const id = s[0], l = LEAVES.find(q => q[0] === id); if (bare(id)) { say(`${l[1]}: bare now, the leaves come with the spring`); return; } S.leaves.push(id); S.when[id] = day; const t = S.leaves.length === LEAVES.length ? stamp('herbier') : ''; NB.show({ leaf: id }); NB.say = t ? 'The herbarium is complete' + t : ''; changed(); }

  // ------------------------------------------------ what you look at: a note, an envelope, a card on a ledge, the post on the mat
  const _o = new THREE.Vector3(), _d = new THREE.Vector3(), _q = new THREE.Quaternion(), _v = new THREE.Vector3();
  function aim() { const c = xrOn() ? XR.ctrl.find(q => q.userData.hand === 'right') ?? camera : camera; c.updateWorldMatrix(true, false); _o.setFromMatrixPosition(c.matrixWorld); _d.set(0, 0, -1).applyQuaternion(_q.setFromRotationMatrix(c.matrixWorld)).normalize(); }
  // how far the ray passes from a point, and how far along it: only what is in front, within reach
  const miss = (p, reach) => { _v.copy(p).sub(_o); const t = _v.dot(_d); if (t < 0.05 || t > reach) return 9; return _v.addScaledVector(_d, -t).length(); };
  const open = () => SHOP.S.open || ITEMS.S.mode || ITEMS.S.placing || NB.on || o.busy?.();
  function look() {                                                   // (never through a door or a wall: a note is read from its own side, a card must be in sight)
    if (open()) return null; aim();
    for (const s of sites) { const st = stOf(s.e); if (st !== 'new' && st !== 'done') continue; if (s.slate) { s.at.copy(SL.g.position); s.n.set(0, 0, -1); } else { s.g.getWorldPosition(s.at); s.n.set(0, 0, 1).applyQuaternion(s.g.getWorldQuaternion(_q)); } if (Math.abs(s.at.x - PL.pos.x) > 2.4 || Math.abs(s.at.z - PL.pos.z) > 2.4) continue; if (_v.copy(PL.pos).sub(s.at).dot(s.n) > 0.02 && miss(s.at, 2.0) < (s.slate ? 0.24 : 0.17)) return { note: s, st }; }
    for (let i = 0; i < 12; i++) { const m = CARD[i]; if (m.visible && Math.abs(m.position.x - PL.pos.x) < 2.6 && Math.abs(m.position.z - PL.pos.z) < 2.6 && miss(m.position, 2.8) < 0.18 && (o.sight?.(_o, m.position) ?? true)) return { card: i }; }
    if (mailB.visible && PL.pos.z < HOME.front[1] - 0.3 && miss(mailB.position, 3) < 0.26) return { mail: 1 }; return null;
  }
  const act = h => h.note ? h.st === 'done' ? `${h.note.e.who}: an envelope for you (E: take it)` : h.note.slate ? 'The slate: a message from Mme Kieffer (E: read it)' : h.note.e.kind === 'board' ? 'A slip from the mairie (E: read it)' : `A note pinned to the door (E: read it)` : h.card !== undefined ? 'An old postcard (E: pick it up)' : 'The post has come (E: pick it up)';
  let last = '', told = '', hush = 0; const tell = t => { say(t); hush = 3.2; last = told = t; };      // what we just said stands for a moment before the next prompt
  const onStep = () => { for (const w of ITEMS.S.put) if (w.it.er && Math.abs(w.at[0] - PL.pos.x) < 2.2 && Math.abs(w.at[2] - PL.pos.z) < 2.2 && miss(_w.fromArray(w.at), 2.6) < 0.2) return w; return null; }, _w = new THREE.Vector3();
  function prompt() { if (hush > 0 && !look()) return true; const h = look(); let t = '', w; if (h) t = act(h); else if (!open() && (w = onStep())) t = title(w.it) + ' (E: pick it up)'; else if (!open() && !PL.sit) { if (nearBox() && (lettered() || written() || G.blank())) t = lettered() || written() ? 'Letter box (E: post it)' : 'Letter box (E: write a postcard)'; else { leafAt = nearLeaf(); if (leafAt && !ITEMS.S.held) t = `${LEAVES.find(l => l[0] === leafAt[0])[1]} (E: a leaf for the herbarium)`; } } if (t !== last) { last = t; if (t) say(t); } return !!t; }
  function take(e) { if (!e) return null; const t = { ...e, st: 'taken' }; S.taken.push(t); const s = sites.find(q => q.e.id === e.id); if (s) s.e = t; return t; }
  function use() {                                                    // E, the trigger, USE: true when it was ours
    const h = look(); if (h) { last = '';
      if (h.note) { const s = h.note; if (h.st === 'done') { paid(s.e); return true; } take(s.e); NB.show({ note: s.e }); changed(); return true; }
      if (h.mail) { letters(); return true; }
      S.cards.push(h.card); const t = S.cards.length === 12 ? stamp('cartes') : ''; NB.show({ card: h.card }); NB.say = t ? 'The album is complete' + t : `${S.cards.length} of 12 old postcards · in the notebook`; near(); changed(); return true; }
    if (open() || PL.sit) return false; if (nearBox() && (lettered() || written() || G.blank())) { last = ''; post(); return true; } return false;
  }
  const useLeaf = () => { if (open() || PL.sit || ITEMS.S.held) return false; const s = nearLeaf(); if (!s) return false; last = ''; pluck(s); return true; };
  function finish(e) { e.st = 'done'; const s = sites.find(q => q.e.id === e.id); if (s) s.e = e; show(); tell(e.kind === 'letter' ? `Posted for ${e.who} · an envelope is waiting on the door, ${e.addr}` : `That is what ${e.who} asked for · take the envelope, ${e.kind === 'slate' ? 'tucked in the slate' : e.addr}`); changed(); }
  function paid(e) {
    S.taken = S.taken.filter(t => t.id !== e.id); S.shut.push(e.id); S.n++; let t = 'In the envelope: '; if (e.pay) { SHOP.S.wallet = Math.round((SHOP.S.wallet + e.pay) * 100) / 100; S.got += e.pay; t += SHOP.euro(e.pay); } if (e.gift) { ITEMS.bag().push({ n: e.gift[0], from: e.gift[1], p: 0 }); t += (e.pay ? ' and ' : '') + e.gift[2]; }
    t += (S.n === 1 ? stamp('premier') : S.n >= 10 ? stamp('dix') : '') || (PIECES.some(p => p.need === S.n) ? ' · Mme Bauer at the Antiquités has heard of you' : ''); const i = sites.findIndex(q => q.e.id === e.id); if (i >= 0) { sites[i].g.removeFromParent(); sites.splice(i, 1); } chalk(); tell(t); changed();
  }

  // ------------------------------------------------ the antiques shop keeps pieces for you; they stand in the flat
  const shelf = extra0 => SHOP.S.extra = id => { const L = extra0?.(id) ?? []; if (id !== 'antiquaire') return L; return [...L, ...PIECES.filter(p => S.n >= p.need && !S.pieces.includes(p.n)).map(p => ({ n: p.n, p: p.p, act() { if (p.p > SHOP.S.wallet + 1e-9) return 'Not enough money'; SHOP.S.wallet = Math.round((SHOP.S.wallet - p.p) * 100) / 100; S.pieces.push(p.n); FLAT.show(S.pieces); const t = S.pieces.length === PIECES.length ? stamp('chezmoi') : ''; changed(); return `${p.t} · Mme Bauer has it carried to your flat${t}`; } }))]; };
  let shelved = false;                                                  // (hung on at the first step: the fishmonger's rows are set after us)
  const FLAT = buildPieces(THREE, scene, HOME, roomM, o.merge, o.solid, () => DAY.D.min);

  // ------------------------------------------------ now and then: what was put down, where you have been
  let t1 = 0, t2 = 0; const SETTLE = new WeakSet();   // (a thing put down is looked at twice: its own word first, then ours)
  const near = () => { for (let i = 0; i < 12; i++) CARD[i].visible = !S.cards.includes(i) && Math.hypot(CARDS[i].p[0] - PL.pos.x, CARDS[i].p[2] - PL.pos.z) < 22; };
  function update(dt) {
    if (!shelved) { shelved = true; shelf(SHOP.S.extra); } if ((hush -= dt) > 0 && !open()) say(told); if (DAY.D.day !== day) { newDay(); near(); } if ((t1 -= dt) > 0) return; t1 = 0.35;
    for (const s of sites) s.g.visible = Math.hypot(PL.pos.x - (s.D ? s.D.mid[0] : s.slate ? SL.g.position.x : s.g.position.x), PL.pos.z - (s.D ? s.D.mid[1] : s.slate ? SL.g.position.z : s.g.position.z)) < 34; near();
    const inHome = Math.hypot(PL.pos.x - SL.g.position.x, PL.pos.z - SL.g.position.z) < 26; SL.g.visible = inHome; mailB.visible = inHome && mailIn().length > 0; if (inHome) { SL.m.color.copy(roomM.color); SL.w.color.set(0x5f4528).multiply(roomM.color); mailB.material.color.copy(roomM.color); } FLAT.update(inHome);
    for (const w of ITEMS.S.put) { const it = w.it; if (it.tk !== undefined) continue; const e = S.taken.find(q => q.st === 'taken' && wants(q, it) && !it.b && atTarget(q, w.at[0], w.at[1], w.at[2], q.to.room ? roomAt(...w.at) : null)); if (e && !(SETTLE.has(w) || !SETTLE.add(w))) continue; if (e) { it.tk = day; if (e.any) it.fl2 = 1; if (it.er) delete it.er; finish(e); break; } }
    for (const e of today) if ((e.kind === 'book' || e.kind === 'letter') && stOf(e) === 'new' && ITEMS.bag().some(it => it.er === e.id)) { take(e); say(`For ${e.who} · ${e.kind === 'book' ? 'back to the library' : 'to a yellow letter box'}: it is in your notebook`); show(); changed(); break; }   // picked off the step without reading the note
    if ((t2 -= t1) > 0) return; t2 = 1.4;
    for (const w of [...ITEMS.S.put]) if (w.it.tk !== undefined && !w.it.fl2 && roomAt(...w.at) !== 'home' && Math.hypot(w.at[0] - PL.pos.x, w.at[2] - PL.pos.z) > 16) ITEMS.lift(w);   // taken in once you have gone
    for (const p of PLACES) { if (S.places.includes(p[0])) continue; const q = p[2]; if (q.room ? roomAt(PL.pos.x, PL.pos.y, PL.pos.z) === q.room : Math.hypot(PL.pos.x - q.at[0], PL.pos.z - q.at[1]) < q.r && (q.y === null || Math.abs(PL.pos.y - q.y) < 1.6)) { S.places.push(p[0]); const n = S.places.length, t = n === PLACES.length ? stamp('arpenteur') : n === 12 ? stamp('flaneur') : ''; if (t) say(p[1] + t); changed(); } }
  }
  const save = () => ({ v: 1, ...S });
  function load(s) { if (s?.v !== 1) return; for (const k of ['taken', 'shut', 'cards', 'leaves', 'places', 'posted', 'mail', 'pieces']) if (Array.isArray(s[k])) S[k] = s[k]; for (const k of ['n', 'sent', 'got']) if (Number.isFinite(s[k])) S[k] = s[k]; for (const k of ['when', 'stamps']) if (s[k] && typeof s[k] === 'object') S[k] = s[k]; S.taken = S.taken.filter(e => e?.id && e.to && e.fr); FLAT.show(S.pieces); day = -1; }
  // the bag's own actions for these things
  const acts = it => !it.k && it.n === 'CARTE POSTALE' ? [['Write', () => { ITEMS.close(); NB.write(xrOn()); }]] : [];
  void dirty; return { P, S, NB, G, use, useLeaf, prompt, update, save, load, acts, sites, homes, CARD, SPOT, FLAT, SL, get today() { return today; }, mailIn, BOXES, stOf, open: xr => { NB.open(xr); } };
}
// the calendar's place in index.html also serves the notebook: while it is open it gets the keys, the stick and the trigger
export function withBook(CAL, book) {
  const nb = () => { const b = book(); return b?.NB.on ? b.NB : null; };
  return Object.create(CAL, { on: { get: () => CAL.on || !!nb() }, key: { value: c => (nb() ?? CAL).key(c) }, close: { value: () => (nb() ?? CAL).close() }, pick: { value: () => (nb() ?? CAL).pick() }, move: { value: (x, y) => (nb() ?? CAL).move(x, y) } });
}
