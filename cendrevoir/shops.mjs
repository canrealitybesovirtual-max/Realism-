// Cendrevoir: the shops (step 11). Every shop keeps Friday's hours (plan.mjs SHOPS): shut, its door stays locked
// ("Ferme" and when it opens again) and nobody is behind the counter; open, the keeper stands there (a low-poly
// figure in the shop's colours, breathing, turning to look at you), says bonjour when you come in (the browser's
// French voice if it has one) and au revoir when you go. Step up to the counter (E / trigger) and the price board's
// list opens on a panel in front of you: choose (W / S, arrows or the right stick), buy (E / Enter / trigger), close
// (Q / Esc / grip). You start the day with 80 euros; what you buy goes in your bag (B / left X shows it). The hire
// rowboat needs a ticket from the Location de barques.

import { addDetail } from './detail.mjs';
export function makeShops(THREE, scene, camera, P, T, sfx = {}) {
  const S = { wallet: P.WALLET0, bag: [], open: null, sel: 0, inside: null, said: 0, hired: false };
  const euro = v => v.toFixed(2).replace('.', ',') + ' €';
  const price = s => /^\d+,\d\d$/.test(s) ? parseFloat(s.replace(',', '.')) : null;
  const listOf = sh => (Array.isArray(sh.list) ? sh.list : P.SIGNS[sh.list].list).map(([n, p]) => ({ n, p: price(p) })).filter(r => r.p !== null);
  const hour = min => (min % 1440) / 60;
  const isOpen = (sh, min) => sh.hours.some(([a, b]) => hour(min) >= a && hour(min) < b);
  const nextOpen = (sh, min) => { const h = hour(min), n = sh.hours.find(([a]) => a > h); return n ? n[0] : sh.hours[0][0]; };
  const hhmm = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.round((h % 1) * 60)).padStart(2, '0')}`;
  // the shop a door or an interior belongs to (the salon's interior is 'salon', its door 'salon-the')
  const shopOf = id => P.SHOPS[id] ? id : id === 'salon-the' ? 'salon' : null;

  // ------------------------------------------------ the keepers: one figure per shop, behind its counter
  const keepers = {};
  for (const I of T.interiors) {
    const id = shopOf(I.id), sh = id && P.SHOPS[id]; if (!sh || !I.staff) continue;
    const g = new THREE.Group(), C = c => addDetail(THREE, new THREE.MeshLambertMaterial({ color: c }), 2, 6, 0.55), skin = new THREE.MeshLambertMaterial({ color: 0xd8a88a });   // woven cloth (CC0 scan)
    const part = (geo, m, x, y, z) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); g.add(o); return o; };
    part(new THREE.CylinderGeometry(0.17, sh.woman ? 0.24 : 0.16, 0.85, 8), C(sh.woman ? sh.col : 0x2a2a30), 0, 0.42, 0);                 // legs or skirt
    const torso = part(new THREE.CylinderGeometry(0.2, 0.17, 0.62, 8), C(sh.col), 0, 1.16, 0);
    part(new THREE.BoxGeometry(0.34, 0.75, 0.02), C(sh.apron), 0, 0.95, -0.18);                                                       // apron
    for (const sd of [-1, 1]) { const arm = part(new THREE.CylinderGeometry(0.055, 0.05, 0.6, 6), C(sh.col), sd * 0.25, 1.13, -0.05); arm.rotation.x = -0.45; arm.rotation.z = sd * 0.12; part(new THREE.SphereGeometry(0.05, 6, 4), skin, sd * 0.24, 0.88, -0.22); }
    const head = new THREE.Group(); head.position.set(0, 1.6, 0); g.add(head);
    const hm = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), skin); hm.scale.set(0.9, 1.1, 1); head.add(hm);
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.118, 10, 8, 0, Math.PI * 2, 0, sh.woman ? Math.PI * 0.62 : Math.PI * 0.45), C(sh.hair)); hair.position.set(0, 0.02, 0.01); head.add(hair);
    if (sh.woman) { const bun = new THREE.Mesh(new THREE.SphereGeometry(0.06, 6, 5), C(sh.hair)); bun.position.set(0, 0.05, 0.11); head.add(bun); }
    for (const sd of [-1, 1]) { const e = new THREE.Mesh(new THREE.SphereGeometry(0.014, 4, 3), C(0x1a1612)); e.position.set(sd * 0.038, 0.02, -0.095); head.add(e); }
    part(new THREE.CylinderGeometry(0.045, 0.05, 0.1, 6), skin, 0, 1.5, 0);
    g.position.set(...I.staff.p); g.rotation.y = Math.atan2(-I.staff.face[0], -I.staff.face[1]);
    g.traverse(o => { if (o.isMesh) o.castShadow = true; }); scene.add(g);
    keepers[id] = { g, head, torso, I, sh, yaw: g.rotation.y, ph: g.position.x };
  }

  // ------------------------------------------------ the shop panel: a canvas held in front of you
  const cv = document.createElement('canvas'); cv.width = 512; cv.height = 384; const cx = cv.getContext('2d');
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace;
  const panel = new THREE.Mesh(new THREE.PlaneGeometry(0.64, 0.48), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
  panel.position.set(0, -0.05, -0.85); panel.renderOrder = 999; panel.visible = false; camera.add(panel);
  function draw(note = '') {
    const id = S.open, sh = P.SHOPS[id], L = listOf(sh);
    cx.clearRect(0, 0, 512, 384); cx.fillStyle = 'rgba(28,30,28,0.92)'; cx.fillRect(0, 0, 512, 384); cx.strokeStyle = '#c9a24a'; cx.lineWidth = 4; cx.strokeRect(6, 6, 500, 372);
    cx.fillStyle = '#f2ecd8'; cx.font = 'bold 26px serif'; cx.fillText(sh.title, 22, 44);
    cx.font = '16px sans-serif'; cx.fillStyle = '#b9b09a'; cx.fillText(sh.keeper + ' · ' + sh.hours.map(([a, b]) => hhmm(a) + '–' + hhmm(b)).join(', '), 22, 68);
    L.forEach((r, i) => { const y = 102 + i * 30; if (i === S.sel) { cx.fillStyle = '#4a5a3a'; cx.fillRect(16, y - 21, 480, 28); }
      cx.fillStyle = '#f2ecd8'; cx.font = 'bold 18px sans-serif'; cx.fillText(r.n, 26, y); cx.textAlign = 'right'; cx.fillText(euro(r.p), 486, y); cx.textAlign = 'left'; });
    cx.fillStyle = '#e8c45a'; cx.font = 'bold 18px sans-serif'; cx.fillText('Wallet ' + euro(S.wallet), 22, 362); cx.fillStyle = '#b9b09a'; cx.font = '14px sans-serif'; cx.textAlign = 'right'; cx.fillText(note || 'choose · buy · close', 490, 362); cx.textAlign = 'left';
    tex.needsUpdate = true;
  }
  function speak(t) { try { const u = new SpeechSynthesisUtterance(t); u.lang = 'fr-FR'; u.rate = 0.95; const v = speechSynthesis.getVoices().find(v => v.lang?.startsWith('fr')); if (v) u.voice = v; speechSynthesis.speak(u); } catch { } }

  // can this door be opened now? (always from inside)
  function doorOK(doorId, min, pos) {
    const id = shopOf(doorId), sh = id && P.SHOPS[id]; if (!sh) return true;
    const I = T.interiors.find(x => shopOf(x.id) === id || x.id === doorId); if (I && pos.x > I.rect[0] && pos.x < I.rect[2] && pos.z > I.rect[1] && pos.z < I.rect[3]) return true;
    return isOpen(sh, min);
  }
  const closedMsg = (doorId, min) => { const sh = P.SHOPS[shopOf(doorId)]; return `${sh.title}: Fermé · opens at ${hhmm(nextOpen(sh, min))}`; };
  // E at the counter: open the panel
  function nearKeeper(pos, min) { for (const [id, k] of Object.entries(keepers)) { if (!k.g.visible) continue; if (Math.hypot(pos.x - k.g.position.x, pos.z - k.g.position.z) < 2.8 && Math.abs(pos.y - k.g.position.y) < 1.5) return id; } return null; }
  function openPanel(id) { S.open = id; S.sel = 0; panel.visible = true; draw(); sfx.bell?.(); }
  function close() { S.open = null; panel.visible = false; }
  function move(d) { if (!S.open) return; const n = listOf(P.SHOPS[S.open]).length; S.sel = (S.sel + d + n) % n; draw(); }
  function buy() {
    if (!S.open) return ''; const sh = P.SHOPS[S.open], r = listOf(sh)[S.sel];
    if (r.p > S.wallet + 1e-9) { draw('Pas assez d’argent'); return 'Not enough money'; }
    S.wallet = Math.round((S.wallet - r.p) * 100) / 100; S.bag.push({ n: r.n, from: sh.title, p: r.p });
    if (S.open === 'barques' && /HEURE|JOURN/.test(r.n)) S.hired = true;
    sfx.coin?.(); draw('Merci ! ' + r.n); return `${r.n} · ${euro(r.p)} · left ${euro(S.wallet)}`;
  }
  function bagText() { if (!S.bag.length) return 'Your bag is empty · ' + euro(S.wallet); const c = {}; for (const b of S.bag) c[b.n] = (c[b.n] || 0) + 1; return 'Bag: ' + Object.entries(c).map(([n, k]) => (k > 1 ? k + ' x ' : '') + n.toLowerCase()).join(', ') + ' · ' + euro(S.wallet); }

  // every frame: keepers in or out with the hours, looking at you, greetings
  function update(dt, pos, min, inside, say) {
    for (const [id, k] of Object.entries(keepers)) {
      k.g.visible = isOpen(k.sh, min);
      if (!k.g.visible) continue;
      k.ph += dt; k.torso.scale.y = 1 + 0.012 * Math.sin(k.ph * 1.6);
      const dx = pos.x - k.g.position.x, dz = pos.z - k.g.position.z, d = Math.hypot(dx, dz);
      let want = 0; if (d < 7) { want = Math.atan2(-dx, -dz) - k.yaw; want = ((want + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; want = Math.max(-1.1, Math.min(1.1, want)); }
      k.head.rotation.y += (want - k.head.rotation.y) * Math.min(1, dt * 3);
    }
    const here = inside ? shopOf(inside.id) : null;
    if (here !== S.inside) {
      const was = S.inside; S.inside = here;
      if (here && keepers[here]?.g.visible) { const t = 'Bonjour !'; say?.(`${P.SHOPS[here].keeper}: ${t}`); speak(here === 'salon' ? 'Good morning! Bonjour !' : (hour(min) >= 18 ? 'Bonsoir !' : 'Bonjour !')); }
      if (was && keepers[was]?.g.visible) speak(hour(min) >= 17 ? 'Au revoir, bonne soirée !' : 'Au revoir, bonne journée !');
      if (!here) close();
    }
  }
  return { S, update, doorOK, closedMsg, nearKeeper, openPanel, close, move, buy, bagText, euro, keepers, shopOf };
}
