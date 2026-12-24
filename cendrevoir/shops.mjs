import { hoursOn as calHours, whyShut, stallList, stallName, shopList } from './seasonshop.mjs';
import { FSTALLS } from './feastplan.mjs';
import { dateOf, WD, MO } from './season.mjs';
// Cendrevoir: the shops (step 11). Every shop keeps its hours (plan.mjs SHOPS, by the calendar: seasonshop.mjs): shut, its door stays locked
// ("Ferme" and when it opens again); open, the counter serves you (there are no people in the town).
// Step up to the counter (E / trigger) and the price board's
// list opens on a panel in front of you: choose (W / S, arrows or the right stick), buy (E / Enter / trigger), close
// (Q / Esc / grip). You start the day with 80 euros; what you buy goes in your bag (B / left X shows it). The hire
// rowboat needs a ticket from the Location de barques.

export function makeShops(THREE, scene, camera, P, T, sfx = {}) {
  // the market stalls are shops too (no door, no room): a counter point behind each table, Friday 7-18, Saturday 7-13
  const SH = { ...P.SHOPS }; for (const [i, m] of (P.MARKET ?? []).entries()) SH['marche-' + i] = { title: 'Marché · ' + (P.MARKET_NAMES?.[m.kind] ?? m.kind), keeper: 'stall ' + (i + 1), hours: [[7, 18]], sat: [[7, 13]], sun: [], list: P.MARKET_LISTS?.[m.kind] ?? [], stall: m };
  const S = { wallet: P.WALLET0, bag: [], open: null, sel: 0, inside: null, said: 0, hired: false, min: 0, menu: null, extra: null };
  const euro = v => v.toFixed(2).replace('.', ',') + ' €';
  const price = s => /^\d+,\d\d$/.test(s) ? parseFloat(s.replace(',', '.')) : null;
  const baseOf = sh => Array.isArray(sh.list) ? sh.list : P.SIGNS[sh.list].list, today = () => dayOf(S.min);
  const listOf = sh => (sh.stall ? stallList(sh.stall.kind, sh.list, today()) : shopList(sh.id, baseOf(sh), today())).map(([n, p]) => ({ n, p: price(p) })).filter(r => r.p !== null);
  // what the open panel lists: the price list; at a table only what is served there (tableservice.mjs sets S.menu); and what
  // this shop buys from you (S.extra, set by fishing.mjs: rows { n, p, sell })
  const linesOf = id => { if (SH[id].rows) return SH[id].rows();      // a desk that does things (hotel, bank, cash machine: hotelgame.mjs): rows { n, p or t, act }
     const L = listOf(SH[id]); return S.menu ? L.filter(S.menu.ok) : S.extra ? [...L, ...S.extra(id)] : L; };
  const hour = min => (min % 1440) / 60;
  // min counts from Friday 2 October 2026, 00:00 (day 0): Saturday has its own hours (default Friday's), Sunday mostly shut (sun: [] or a morning), holidays as a Sunday
  for (const id in SH) SH[id] = { ...SH[id], id };
  const titleOf = sh => sh.stall ? 'Marché · ' + stallName(sh.stall.kind, P.MARKET_NAMES?.[sh.stall.kind] ?? sh.stall.kind, today()) : sh.title;
  const hoursOn = (sh, d) => calHours(sh.id, sh, d);
  const dayOf = min => Math.floor(min / 1440);
  const HRS = new Map();      // asked of 260 rooms in every frame: a day's hours are looked up once
  const isOpen = (sh, min) => { const d = dayOf(min), h = hour(min); let c = HRS.get(sh); if (!c) HRS.set(sh, c = { d: null, h: null }); if (c.d !== d) { c.d = d; c.h = hoursOn(sh, d); } for (let i = 0; i < c.h.length; i++) if (h >= c.h[i][0] && h < c.h[i][1]) return true; return false; };
  const nextOpen = (sh, min) => {            // 'at 09:00', 'tomorrow at 07:00' or 'Monday at 08:30'
    const d0 = dayOf(min), h = hour(min);
    for (let k = 0; k < 200; k++) { const n = hoursOn(sh, d0 + k).find(([a]) => k > 0 || a > h); if (n) { const t = dateOf(d0 + k); return (k === 0 ? '' : k === 1 ? 'tomorrow ' : k < 7 ? WD[t.wd] + ' ' : `on ${t.d} ${MO[t.m - 1]} `) + 'at ' + hhmm(n[0]); } }
    return 'another day';
  };
  const hhmm = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  // the shop a door or an interior belongs to (the salon's interior is 'salon', its door 'salon-the')
  const shopOf = id => SH[id] ? id : id === 'salon-the' ? 'salon' : null;

  // ------------------------------------------------ the counters: where you buy (no people in the town)
  const keepers = {};
  for (const I of T.interiors) {
    const id = shopOf(I.id), sh = id && SH[id]; if (!sh || !I.staff) continue;
    const g = new THREE.Object3D(); g.position.set(...I.staff.p);
    keepers[id] = { g, I, sh };
  }
  for (const id in SH) { const m = SH[id].stall; if (!m) continue; const g = new THREE.Object3D(); g.position.set(m.x, P.terrainY(m.x, m.z), m.z - m.face * 0.75); keepers[id] = { g, sh: SH[id], stall: m }; }

  for (const f of FSTALLS) { SH[f.id] = f; const g = new THREE.Object3D(); g.position.set(f.x, P.terrainY(f.x, f.z), f.z - f.face * 0.75); keepers[f.id] = { g, sh: f, stall: f }; }      // the feasts' own stalls
  { const f = (P.FEATURES ?? []).find(q => q.kind === 'presse'); if (f && SH.kiosque) { const g = new THREE.Object3D(); g.position.set(f.x, P.terrainY(f.x, f.z), f.z); keepers.kiosque = { g, sh: SH.kiosque, stall: { x: f.x, z: f.z + f.face * 0.9, face: f.face } }; } }      // the newspaper kiosk: bought from in the street like a stall

  // ------------------------------------------------ the shop panel: a canvas held in front of you
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 768; const cx = cv.getContext('2d'); cx.scale(2, 2);
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.48), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  panel.position.set(0, -0.05, -0.85); panel.renderOrder = 999; panel.visible = false; camera.add(panel);
  // on a computer and a phone the list is laid over the page at the panel's own place: the picture is drawn in few big
  // pixels, and on a phone held sideways nobody could read the prices; there it also grows (its right edge stays by the product)
  cv.style.cssText = 'position:fixed;display:none;z-index:6;pointer-events:none;border-radius:3px'; document.body.append(cv); let laid = '';
  function lay(xr) {
    const on = panel.visible && !xr; panel.material.visible = xr; let k = '';
    if (on) { const W = innerWidth, H = innerHeight, per = H / (2 * 0.85 * Math.tan(camera.fov * Math.PI / 360)), h0 = 0.48 * panel.scale.y * per, right = W / 2 + 0.32 * panel.scale.x * per, h = Math.round(Math.max(h0, Math.min(H * 0.7, 290, (right - 8) * 0.75))); k = [Math.round(right - h / 0.75), Math.round(H / 2 + 0.05 * per - h / 2), h].join(); }
    if (k === laid) return; laid = k; cv.style.display = on ? 'block' : 'none'; if (on) { const [l, t, h] = k.split(','); cv.style.left = l + 'px'; cv.style.top = t + 'px'; cv.style.height = h + 'px'; }
  }
  function draw(note = '') {
    const id = S.open, sh = SH[id], all = linesOf(id), V = 8, top = Math.max(0, Math.min(all.length - V, S.sel - 4)), L = all.slice(top, top + V); S.sel = Math.max(0, Math.min(all.length - 1, S.sel));
    cx.clearRect(0, 0, 512, 384); cx.fillStyle = 'rgba(28,30,28,0.92)'; cx.fillRect(0, 0, 512, 384); cx.strokeStyle = '#c9a24a'; cx.lineWidth = 4; cx.strokeRect(6, 6, 500, 372);
    cx.fillStyle = '#f2ecd8'; cx.font = 'bold 26px serif'; cx.fillText(titleOf(sh), 22, 44);
    cx.font = '16px sans-serif'; cx.fillStyle = '#b9b09a'; if (sh.sub) cx.fillText(sh.sub(), 22, 68, 468); else cx.fillText(sh.keeper + ' · today ' + hoursOn(sh, dayOf(S.min)).map(([a, b]) => hhmm(a) + '–' + hhmm(b)).join(', '), 22, 68);
    L.forEach((r, i) => { const y = 102 + i * 30; if (i + top === S.sel) { cx.fillStyle = '#4a5a3a'; cx.fillRect(16, y - 21, 480, 28); }
      cx.fillStyle = '#f2ecd8'; cx.font = 'bold 18px sans-serif'; if (r.sell) cx.fillStyle = '#cfe0a8'; cx.fillText(r.n, 26, y, 350); cx.textAlign = 'right'; cx.fillText(r.act ? r.t ?? (r.p ? euro(r.p) : '') : (r.sell ? '+ ' : '') + (r.t ?? euro(r.p)), 486, y); cx.textAlign = 'left'; });
    if (all.length > V) { cx.fillStyle = 'rgba(201,162,74,0.25)'; cx.fillRect(499, 84, 3, V * 30 - 6); cx.fillStyle = '#c9a24a'; cx.fillRect(499, 84 + (V * 30 - 6) * top / all.length, 3, (V * 30 - 6) * V / all.length); }
    cx.fillStyle = '#e8c45a'; cx.font = 'bold 18px sans-serif'; cx.fillText('Wallet ' + euro(S.wallet), 22, 362); cx.fillStyle = '#b9b09a'; cx.font = '14px sans-serif'; cx.textAlign = 'right'; cx.fillText(note || (S.menu ? S.menu.foot : sh.foot ? sh.foot : all[S.sel]?.sell ? 'choose · sell · close' : 'choose · buy · close'), 490, 362); cx.textAlign = 'left';
    tex.needsUpdate = true;
  }

  // can this door be opened now? (always from inside)
  function doorOK(doorId, min, pos) {
    const id = shopOf(doorId), sh = id && SH[id]; if (!sh) return true;
    const I = T.interiors.find(x => shopOf(x.id) === id || x.id === doorId); if (I && P.inRoom(I, pos.x, pos.z) && Math.abs(pos.y - (I.floor ?? 0)) < 2.6) return true;
    return isOpen(sh, min) || !!sh.pass?.();
  }
  const closedMsg = (doorId, min) => { const sh = SH[shopOf(doorId)]; const w = whyShut(sh.id, sh, dayOf(min)); return `${titleOf(sh)}: Fermé${w ? ' (' + w + ')' : ''} · opens ${nextOpen(sh, min)}`; };
  // in front of an open stall (null: not there), the same rule for its prompt and for E
  const atStall = (k, pos) => { const d = Math.hypot(pos.x - k.stall.x, pos.z - (k.stall.z + k.stall.face * 1.1)); return d < 2.3 && Math.abs(pos.x - k.stall.x) < 1.5 && Math.abs(pos.y - k.g.position.y) < 1.5 ? d : null; };
  // E at the counter: open the panel
  // how far you are from a counter: anywhere along its length serves, not only its middle
  const alongTill = (k, pos) => {
    const dx = pos.x - k.g.position.x, dz = pos.z - k.g.position.z, f = k.I?.staff, h = Math.max(0, (f?.half ?? 0) - 0.3); if (!h) return Math.hypot(dx, dz);
    const n = Math.hypot(f.face[0], f.face[1]) || 1, u = (dx * f.face[1] - dz * f.face[0]) / n, v = (dx * f.face[0] + dz * f.face[1]) / n; return Math.hypot(Math.max(0, Math.abs(u) - h), v);
  };
  function nearKeeper(pos) { const h = keepers[S.inside]; if (h?.stall && h.g.visible && atStall(h, pos) !== null) return S.inside; let best = null, bd = 2.8; for (const id in keepers) { const k = keepers[id]; if (!k.g.visible || k.stall || pos.y < k.g.position.y - 1.6) continue; const d = alongTill(k, pos); if (d < bd && Math.abs(pos.y - k.g.position.y) < 1.5) { bd = d; best = id; } } return best; }   // the nearest counter
  // E that found nothing: inside an open shop, where its counter is; at a stall's place outside its hours, when it opens
  function nothing(pos, yaw) {
    const side = (dx, dz) => { const a = Math.atan2(-dx, -dz) - yaw, d = Math.atan2(Math.sin(a), Math.cos(a)); return Math.abs(d) < 0.6 ? 'ahead' : Math.abs(d) > 2.4 ? 'behind you' : d > 0 ? 'to your left' : 'to your right'; };
    const k = keepers[S.inside];
    if (k && !k.stall) { const dx = k.g.position.x - pos.x, dz = k.g.position.z - pos.z; return k.g.visible ? `The counter is ${Math.max(1, Math.round(Math.hypot(dx, dz) - 1.2))} m ${side(dx, dz)}: step up to it to ${k.sh.what ?? 'buy'}` : closedMsg(S.inside, S.min); }
    let best = null, bd = 3; for (const id in keepers) { const q = keepers[id]; if (!q.stall || q.g.visible) continue; const d = atStall(q, pos); if (d === null || d >= bd) continue; if (side(q.stall.x - pos.x, q.stall.z - pos.z) === 'ahead') { bd = d; best = id; } }
    return best ? closedMsg(best, S.min) : null;
  }
  function openPanel(id) { S.open = id; S.sel = 0; panel.visible = !SH[id].own?.(); panel.scale.setScalar(Math.min(1, Math.tan(camera.fov * Math.PI / 360) * camera.aspect * 0.85 / 0.33)); draw(); sfx.bell?.(); }
  function close() { S.open = null; S.menu = null; panel.visible = false; }
  function move(d) { if (!S.open) return; const n = linesOf(S.open).length; S.sel = (S.sel + d + n) % n; draw(); }
  function buy() {
    if (!S.open) return ''; const sh = SH[S.open], r = linesOf(S.open)[S.sel]; if (!r) return '';
    if (r.act) { const t = r.act(); if (S.open) draw(S.note ?? ''); S.note = null; return t ?? ''; }
    if (r.sell) { const t = r.sell(); sfx.coin?.(); draw('Merci !'); return t; }                    // the shop buys from you
    if (r.p > S.wallet + 1e-9) { draw('Pas assez d’argent'); return 'Not enough money'; }
    if (S.menu && !S.menu.order(r)) { draw('Plus de place'); return 'No room left on the table'; }
    S.wallet = Math.round((S.wallet - r.p) * 100) / 100; if (!S.menu) S.bag.push({ n: r.n, from: titleOf(sh), p: r.p });
    if (S.open === 'barques' && /HEURE|JOURN/.test(r.n)) S.hired = true;
    sfx.coin?.(); draw('Merci ! ' + r.n); return `${r.n} · ${r.t ?? euro(r.p)} · left ${euro(S.wallet)}`;
  }
  function bagText() { if (!S.bag.length) return 'Your bag is empty · ' + euro(S.wallet); const c = {}; for (const b of S.bag) c[b.n] = (c[b.n] || 0) + 1; return 'Bag: ' + Object.entries(c).map(([n, k]) => (k > 1 ? k + ' x ' : '') + n.toLowerCase()).join(', ') + ' · ' + euro(S.wallet); }

  // every frame: counters open with the hours
  function update(dt, pos, min, inside, say, xr = false) {
    lay(xr);
    S.min = min;
    for (const id in keepers) keepers[id].g.visible = isOpen(keepers[id].sh, min);   // counter served in opening hours
    if (S.open && !SH[S.open].free && !keepers[S.open]?.g.visible) { close(); say?.('Closing time: the till is shut'); }   // the panel shuts at closing time
    let here = inside ? shopOf(inside.id) : null;
    if (!here) { let bd = 2.3; for (const id in keepers) { const k = keepers[id]; if (!k.stall || !k.g.visible) continue;   // in front of an open market stall
      const d = atStall(k, pos); if (d !== null && d < bd) { bd = d; here = id; } } }
    if (here !== S.inside) {
      S.inside = here;
      if (here && keepers[here]?.g.visible) say?.(`${titleOf(SH[here])} (E${keepers[here].stall ? '' : ' at the counter'}: ${SH[here].what ?? 'buy'})`);
      if (!here) close();
    }
  }
  const row = () => { if (!S.open) return null; const sh = SH[S.open], r = linesOf(S.open)[S.sel]; return !r || r.act ? null : r ? r.it ?? { n: r.n, from: sh.title, p: r.p, i: 3 } : null; };   // the thing chosen in the list (useitems.mjs shows it)
  // are this interior's lights on? (shops by their hours; rooms that are not shops always)
  const litNow = (intId, min) => { const sh = SH[shopOf(intId)]; return sh ? isOpen(sh, min) || !!sh.lit : true; };
  return { S, SH, listOf, titleOf, hoursOn, update, litNow, doorOK, closedMsg, nearKeeper, openPanel, close, move, buy, row, bagText, euro, keepers, shopOf, nothing };
}
