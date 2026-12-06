// In-world results panel for the headset (the desktop panel is src/ui/results.js; the 2D page is not
// visible in a session): floats in front of the driver's eye, riding in the car, once the car stands at
// the stop control. Stage time, NEW BEST / delta to the personal best, splits against the best run's,
// penalties, damage, average speed, prize money, the top ten (multiplayer: the room's results).
// Point with either controller (laser from its target-ray pose) and pull the trigger on a button;
// A restarts, B goes to the next stage (main.js routes those buttons here while it is open).
// One canvas texture, redrawn only when the hover or the content changes (src/xr/vrpanel.js style).
import * as THREE from 'three';
import { fmtTime as fmt, fmtDelta } from '../stage/times.js';

const W = 1024, H = 720, SIZE = [0.66, 0.464];   // canvas px, panel m
const PLACE = { up: -0.05, fwd: 0.6 };            // from the eye, car space (m)
const BTN = { y: 612, h: 66, pad: 28, gap: 14 };
const money = v => '$' + Math.round(v).toLocaleString('en-US');

export class VRResults {
  // vrs: the VRSeat (hands with rays, car, options, pulse)
  constructor(vrs) {
    this.vrs = vrs;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    this.cv = cv; this.x = cv.getContext('2d'); this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE[0], SIZE[1]), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, fog: false, depthTest: false, depthWrite: false }));
    this.mesh.name = 'vr-results-panel'; this.mesh.renderOrder = 58; this.mesh.visible = false;
    vrs.car.root.add(this.mesh);
    this.lasers = {}; for (const side of ['left', 'right']) {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffcf4a, transparent: true, opacity: 0.8, depthTest: false, fog: false, toneMapped: false }));
      l.frustumCulled = false; l.renderOrder = 59; l.visible = false; vrs.car.root.add(l); this.lasers[side] = l;
    }
    this.open = false; this.hover = -1; this.key = ''; this.prevTrig = { left: false, right: false }; this.r = null; this.h = null;
    this._v = new THREE.Vector3(); this._n = new THREE.Vector3(); this._u = new THREE.Vector3(); this._w = new THREE.Vector3(); this._m = new THREE.Matrix4();
  }
  // r, h: as src/ui/results.js showResults
  show(r, h) { this.r = r; this.h = h; this.open = true; this.mesh.visible = true; this.key = ''; this.place(); }
  hide() { this.open = false; this.mesh.visible = false; for (const l of Object.values(this.lasers)) l.visible = false; }
  buttons() {
    const h = this.h, can = h.canRestart ? h.canRestart() : true;
    return [
      { t: can === true ? 'Restart' : 'Wait for host', fn: () => { this.hide(); h.restart(); }, off: can !== true, main: true },
      { t: 'Next stage', fn: () => h.next() },
      { t: 'Garage', fn: () => h.garage?.(), off: !h.garage },
      { t: 'Main menu', fn: () => h.quit() },
    ];
  }
  // controller buttons (main.js): A restart, B next stage
  press(i) { const b = this.buttons()[i]; if (b && !b.off) b.fn(); }
  // every frame while presenting (main.js, after the camera rig is placed)
  update(paused) {
    if (!this.open) return;
    this.mesh.visible = !paused;   // the pause panel (src/xr/vrpanel.js) takes its place while open
    const vrs = this.vrs, m = this.mesh, c = m.position, items = this.buttons();
    const n = this._n.set(0, 0, 1).applyQuaternion(m.quaternion), u = this._u.set(1, 0, 0).applyQuaternion(m.quaternion), w = this._w.set(0, 1, 0).applyQuaternion(m.quaternion);
    let hover = -1;
    for (const side of ['left', 'right']) {
      const hd = vrs.hands[side], l = this.lasers[side]; l.visible = false;
      if (paused || !hd.ok || !hd.ray) continue;
      const den = hd.ray.d.dot(n); if (den > -1e-4) continue;
      const t = this._v.subVectors(c, hd.ray.o).dot(n) / den; if (t < 0 || t > 3) continue;
      const hit = this._v.copy(hd.ray.o).addScaledVector(hd.ray.d, t), dx = hit.clone().sub(c), px = (dx.dot(u) / SIZE[0] + 0.5) * W, py = (0.5 - dx.dot(w) / SIZE[1]) * H;
      const a = l.geometry.attributes.position; a.setXYZ(0, hd.ray.o.x, hd.ray.o.y, hd.ray.o.z); a.setXYZ(1, hit.x, hit.y, hit.z); a.needsUpdate = true; l.visible = px >= 0 && px <= W && py >= 0 && py <= H;
      const trig = (hd.src?.gamepad?.buttons?.[0]?.value || 0) > 0.6, i = this.hit(px, py, items.length);
      if (i >= 0) { hover = i; if (trig && !this.prevTrig[side] && !items[i].off) { vrs.pulse(side, 0.3, 15); this.prevTrig[side] = trig; items[i].fn(); return; } }
      this.prevTrig[side] = trig;
    }
    this.draw(items, hover);
  }
  hit(px, py, k) {
    if (py < BTN.y || py > BTN.y + BTN.h) return -1;
    const bw = (W - 2 * BTN.pad - (k - 1) * BTN.gap) / k, i = Math.floor((px - BTN.pad) / (bw + BTN.gap));
    return i >= 0 && i < k && px - BTN.pad - i * (bw + BTN.gap) <= bw ? i : -1;
  }
  // in front of the eye, facing it
  place() {
    const e = this.vrs.car.eye, o = this.vrs.opt, m = this.mesh;
    m.position.set(e.x, e.y + (o.seatY || 0) + PLACE.up, e.z + (o.seatZ || 0) + PLACE.fwd);
    m.quaternion.setFromRotationMatrix(this._m.lookAt(this._v.set(e.x, e.y + (o.seatY || 0), e.z + (o.seatZ || 0)), m.position, new THREE.Vector3(0, 1, 0)));
  }
  draw(items, hover) {
    const r = this.r, room = this.h.room?.() || null;
    const key = items.map(i => i.t + (i.off ? 0 : 1)).join('|') + hover + JSON.stringify(room); if (key === this.key) return; this.key = key;
    const x = this.x, P = 36;
    x.clearRect(0, 0, W, H);
    x.fillStyle = 'rgba(8,11,15,0.93)'; rr(x, 4, 4, W - 8, H - 8, 30); x.fill(); x.strokeStyle = r.newBest ? 'rgba(62,207,110,0.9)' : 'rgba(212,160,23,0.75)'; x.lineWidth = 4; x.stroke();
    x.fillStyle = '#ffc21a'; x.fillRect(30, 4, 300, 6); x.fillStyle = '#ff5a36'; x.fillRect(330, 4, 80, 6);
    x.textBaseline = 'middle'; x.textAlign = 'left';
    x.fillStyle = '#ffcf4a'; x.font = 'italic 900 34px system-ui,sans-serif'; x.fillText('STAGE FINISHED', P, 46);
    x.fillStyle = '#8d99a6'; x.font = '22px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText(clip(x, `${r.stage} · ${r.carName}`, 560), W - P, 48);
    // time and the delta to the personal best
    x.textAlign = 'left'; x.fillStyle = '#f2f4f6'; x.font = 'italic 900 96px system-ui,sans-serif'; x.fillText(fmt(r.time), P, 128);
    const tw = x.measureText(fmt(r.time)).width, vs = r.prevBest ? r.time - r.prevBest.time : null;
    const chip = r.newBest ? (r.prevBest ? `NEW BEST ${fmtDelta(vs)}` : 'NEW BEST') : `${fmtDelta(vs)} TO BEST`;
    x.font = '800 28px system-ui,sans-serif'; const cw = x.measureText(chip).width + 32;
    x.fillStyle = r.newBest ? '#3ecf6e' : vs > 0 ? '#3a1714' : '#13301e'; rr(x, P + tw + 28, 106, cw, 48, 10); x.fill();
    x.fillStyle = r.newBest ? '#04140a' : vs > 0 ? '#ff5a4f' : '#3ecf6e'; x.fillText(chip, P + tw + 44, 131);
    if (r.rank) { x.fillStyle = '#8d99a6'; x.font = '22px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText(`#${r.rank} of ${r.count} runs`, W - P, 131); }
    // left: the numbers
    const rows = [[r.prevBest && r.newBest ? 'Previous best' : 'Personal best', r.prevBest ? fmt(r.prevBest.time) : fmt(r.time), null], ['Par', r.par ? fmt(r.par) : '-', r.par ? r.time - r.par : null],
      ...r.splits.map((s, i) => [`Split ${i + 1} · ${(s.s / 1000).toFixed(1)} km`, fmt(s.t), s.best != null ? s.t - s.best : null]),
      ['Average speed', r.avgText, null], ['Penalties', [r.resets ? `${r.resets} reset +${r.resets * 5} s` : '', r.jump ? 'jump start +10 s' : ''].filter(Boolean).join(', ') || 'none', null],
      ['Damage', `${Math.round(r.dmg * 100)} %`, null],
      ['Prize money', r.prize ? '+' + money(r.prize.earned) : '-', null], ...(r.prize ? [['Wallet', money(r.prize.money), null]] : [])];
    let y = 196;
    for (const [l, v, d] of rows) {
      x.textAlign = 'left'; x.fillStyle = '#8d99a6'; x.font = '24px system-ui,sans-serif'; x.fillText(l, P, y);
      x.textAlign = 'right'; x.fillStyle = l === 'Prize money' && r.prize ? '#3ecf6e' : '#f2f4f6'; x.font = 'bold 26px ui-monospace,Menlo,monospace'; x.fillText(v, 400, y);
      if (d != null) { x.fillStyle = d < 0 ? '#3ecf6e' : '#ff5a4f'; x.font = 'bold 22px ui-monospace,Menlo,monospace'; x.fillText(fmtDelta(d), 500, y); }
      y += 38;
    }
    if (!r.prize && r.noPrize) { x.textAlign = 'left'; x.fillStyle = '#8d99a6'; x.font = '20px system-ui,sans-serif'; x.fillText(clip(x, r.noPrize, 470), P, Math.min(y, 600)); }
    // right: the top ten (or the room's results)
    const X0 = 540, X1 = W - P;
    x.fillStyle = '#10151b'; rr(x, X0 - 14, 170, X1 - X0 + 28, 424, 16); x.fill();
    x.textAlign = 'left'; x.fillStyle = '#b8c2cc'; x.font = '800 20px system-ui,sans-serif'; x.fillText(room ? 'ROOM RESULTS' : 'YOUR TOP 10', X0, 196);
    const list = room ? room.map(e => ({ n: e.pos ? String(e.pos) : '', a: e.name, b: e.text, me: e.me })) : r.top.map((e, i) => ({ n: String(i + 1), a: fmt(e.time), b: i ? '+' + (e.time - r.top[0].time).toFixed(2) : new Date(e.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }), me: e.date === r.run.date && e.time === r.run.time }));
    list.slice(0, 10).forEach((e, i) => {
      const yy = 232 + i * 37;
      if (e.me) { x.fillStyle = 'rgba(255,194,26,0.16)'; x.fillRect(X0 - 8, yy - 17, X1 - X0 + 16, 34); x.fillStyle = '#ffc21a'; x.fillRect(X0 - 8, yy - 17, 4, 34); }
      x.textAlign = 'left'; x.fillStyle = e.me ? '#ffc21a' : '#8d99a6'; x.font = 'bold 22px ui-monospace,Menlo,monospace'; x.fillText(e.n, X0 + 4, yy);
      x.fillStyle = '#f2f4f6'; x.fillText(clip(x, e.a, 230), X0 + 48, yy);
      x.textAlign = 'right'; x.fillStyle = '#8d99a6'; x.font = '20px ui-monospace,Menlo,monospace'; x.fillText(e.b, X1, yy);
    });
    // buttons
    const k = items.length, bw = (W - 2 * BTN.pad - (k - 1) * BTN.gap) / k;
    items.forEach((it, i) => {
      const bx = BTN.pad + i * (bw + BTN.gap), on = i === hover && !it.off;
      x.fillStyle = on ? '#ffd24a' : it.main && !it.off ? '#d4a017' : '#1b222a'; rr(x, bx, BTN.y, bw, BTN.h, 14); x.fill();
      x.fillStyle = it.off ? '#56616c' : on || (it.main && !it.off) ? '#111' : '#f2f4f6'; x.font = 'bold 28px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(it.t, bx + bw / 2, BTN.y + BTN.h / 2 + 1);
    });
    x.fillStyle = '#6c7884'; x.font = '19px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText('Point and pull the trigger · A restart · B next stage · hold Y: pause menu', W / 2, H - 20);
    this.tex.needsUpdate = true;
  }
}
function clip(x, s, w) { s = String(s); if (x.measureText(s).width <= w) return s; while (s.length > 1 && x.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; }
function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
