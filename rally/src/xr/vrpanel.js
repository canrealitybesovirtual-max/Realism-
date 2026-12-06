// In-world pause panel for the headset: the pause menu (src/ui/pause.js) has no DOM in VR, so while it
// is open in a session this panel floats in front of the driver's eye (riding in the car) with the same
// actions plus the VR seat options. Point with either controller (a laser from its target-ray pose) and
// pull its trigger to press. Opened / closed with a 0.6 s hold on Y (src/input.js 'VRMenu').
// One canvas texture, redrawn only when the hover or a value changes; three draw calls while open.
import * as THREE from 'three';

const W = 512, H = 820, SIZE = [0.36, 0.5766];   // canvas px, panel m
const PLACE = { up: -0.06, fwd: 0.52 };          // from the eye, car space (m)
const ROW = 58, TOP = 92, PAD = 28;   // twelve rows

export class VRPanel {
  // vrs: the VRSeat (hands with rays, options, recentre, note); pause: PauseMenu (h: restart, reset, quit, canRestart)
  constructor(vrs, pause) {
    this.vrs = vrs; this.pause = pause;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    this.cv = cv; this.x = cv.getContext('2d'); this.tex = new THREE.CanvasTexture(cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SIZE[0], SIZE[1]), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, toneMapped: false, fog: false, depthTest: false, depthWrite: false }));
    this.mesh.name = 'vr-pause-panel'; this.mesh.renderOrder = 60; this.mesh.visible = false;
    vrs.car.root.add(this.mesh);
    this.lasers = {}; for (const side of ['left', 'right']) {
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3));
      const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: 0xffcf4a, transparent: true, opacity: 0.8, depthTest: false, fog: false, toneMapped: false }));
      l.frustumCulled = false; l.renderOrder = 61; l.visible = false; vrs.car.root.add(l); this.lasers[side] = l;
    }
    this.hover = -1; this.key = ''; this.prevTrig = { left: false, right: false }; this.open = false;
    this._v = new THREE.Vector3(); this._n = new THREE.Vector3(); this._u = new THREE.Vector3(); this._w = new THREE.Vector3(); this._m = new THREE.Matrix4();
  }
  items() {
    const o = this.vrs.opt, p = this.pause, r = p.h.canRestart ? p.h.canRestart() : true, cm = Math.round((o.seatY || 0) * 100), cz = Math.round((o.seatZ || 0) * 100);
    return [
      { t: 'Resume', fn: () => p.close(), main: true },
      { t: 'Restart stage', fn: () => { p.m.close(); p.h.restart(); }, off: r !== true },
      { t: 'Reset car to road (+5 s)', fn: () => { p.m.close(); p.h.reset(); } },
      ...(p.h.learn ? [{ t: p.h.learn.label(), fn: () => { p.m.close(); p.h.learn.toggle(); } }] : []),   // learning auto drive: sit in and watch
      { t: 'Recentre view', fn: () => { this.vrs.recentre(); p.close(); } },
      { t: `Seat height ${cm >= 0 ? '+' : ''}${cm} cm`, split: [['-', () => this.seat(-0.01)], ['+', () => this.seat(0.01)]] },
      { t: `Seat fore / aft ${cz >= 0 ? '+' : ''}${cz} cm`, split: [['back', () => this.seat(-0.01, 'seatZ')], ['fwd', () => this.seat(0.01, 'seatZ')]] },
      { t: 'Horizon: ' + (o.horizon ? 'level' : 'follows car'), fn: () => this.toggle('horizon') },
      { t: 'Comfort vignette: ' + (o.vignette ? 'on' : 'off'), fn: () => this.toggle('vignette') },
      { t: 'Gear lever: ' + (o.seqPull !== false ? 'pull = upshift' : 'push = upshift'), fn: () => { o.seqPull = o.seqPull === false; this.vrs.save(); } },
      { t: 'Quit to menu', fn: () => p.h.quit() },
    ];
  }
  seat(d, k = 'seatY') { const o = this.vrs.opt; o[k] = THREE.MathUtils.clamp(Math.round(((o[k] || 0) + d) * 100) / 100, -0.15, 0.15); this.vrs.save(); }
  toggle(k) { this.vrs.opt[k] = !this.vrs.opt[k]; this.vrs.save(); }
  // every XR frame (src/xr/vr.js update)
  update() {
    const vrs = this.vrs, want = !!this.pause?.isOpen && !this.pause.sub;
    if (want !== this.open) { this.open = want; this.mesh.visible = want; if (want) this.place(); else for (const l of Object.values(this.lasers)) l.visible = false; this.key = ''; }
    if (!want) return;
    // panel frame (car space): centre c, normal n toward the eye, u right, w up (as the driver sees it)
    const m = this.mesh, c = m.position, n = this._n.set(0, 0, 1).applyQuaternion(m.quaternion), u = this._u.set(1, 0, 0).applyQuaternion(m.quaternion), w = this._w.set(0, 1, 0).applyQuaternion(m.quaternion);
    const items = this.items(); let hover = -1, part = 0;
    for (const side of ['left', 'right']) {
      const h = vrs.hands[side], l = this.lasers[side]; l.visible = false;
      if (!h.ok || !h.ray) continue;
      const den = h.ray.d.dot(n); if (den > -1e-4) continue;
      const t = this._v.subVectors(c, h.ray.o).dot(n) / den; if (t < 0 || t > 3) continue;
      const hit = this._v.copy(h.ray.o).addScaledVector(h.ray.d, t), dx = this._v.clone().sub(c), px = (dx.dot(u) / SIZE[0] + 0.5) * W, py = (0.5 - dx.dot(w) / SIZE[1]) * H;
      const a = l.geometry.attributes.position; a.setXYZ(0, h.ray.o.x, h.ray.o.y, h.ray.o.z); a.setXYZ(1, hit.x, hit.y, hit.z); a.needsUpdate = true; l.visible = true;
      if (px < 0 || px > W || py < 0 || py > H) continue;
      const i = Math.floor((py - TOP) / ROW);
      if (i >= 0 && i < items.length && px > PAD && px < W - PAD) {
        hover = i; part = px < W / 2 ? 0 : 1;
        const trig = (h.src?.gamepad?.buttons?.[0]?.value || 0) > 0.6;
        if (trig && !this.prevTrig[side] && !items[i].off) { vrs.pulse(side, 0.3, 15); const it = items[i]; (it.split ? it.split[part][1] : it.fn)(); }
        this.prevTrig[side] = trig;
      } else this.prevTrig[side] = (h.src?.gamepad?.buttons?.[0]?.value || 0) > 0.6;
    }
    this.draw(this.items(), hover, part);
  }
  // in front of the eye, facing it
  place() {
    const e = this.vrs.car.eye, o = this.vrs.opt, m = this.mesh;
    m.position.set(e.x, e.y + (o.seatY || 0) + PLACE.up, e.z + (o.seatZ || 0) + PLACE.fwd);
    m.quaternion.setFromRotationMatrix(this._m.lookAt(this._v.set(e.x, e.y + (o.seatY || 0), e.z + (o.seatZ || 0)), m.position, new THREE.Vector3(0, 1, 0)));   // +z toward the eye
  }
  draw(items, hover, part) {
    const key = items.map(i => i.t + (i.off ? 0 : 1)).join('|') + hover + ':' + part; if (key === this.key) return; this.key = key;
    const x = this.x;
    x.clearRect(0, 0, W, H);
    x.fillStyle = 'rgba(8,11,15,0.9)'; rr(x, 4, 4, W - 8, H - 8, 26); x.fill(); x.strokeStyle = 'rgba(212,160,23,0.75)'; x.lineWidth = 3; x.stroke();
    x.fillStyle = '#ffcf4a'; x.font = 'bold 38px system-ui,sans-serif'; x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillText('Paused', PAD, 50);
    x.fillStyle = '#8d99a6'; x.font = '20px system-ui,sans-serif'; x.textAlign = 'right'; x.fillText('hold Y to resume', W - PAD, 52);
    items.forEach((it, i) => {
      const y = TOP + i * ROW, on = i === hover && !it.off;
      if (it.split) {
        x.fillStyle = '#1b222a'; rr(x, PAD, y + 6, W - 2 * PAD, ROW - 12, 12); x.fill();
        for (let k = 0; k < 2; k++) { const bx = k ? W - PAD - 70 : PAD; x.fillStyle = on && part === k ? '#d4a017' : '#2a333d'; rr(x, bx, y + 6, 70, ROW - 12, 12); x.fill(); x.fillStyle = on && part === k ? '#111' : '#f2f4f6'; x.font = it.split[k][0].length > 1 ? 'bold 21px system-ui' : 'bold 32px system-ui'; x.textAlign = 'center'; x.fillText(it.split[k][0], bx + 35, y + ROW / 2); }
        x.fillStyle = '#f2f4f6'; x.font = '24px system-ui,sans-serif'; x.textAlign = 'center'; x.fillText(it.t, W / 2, y + ROW / 2); return;
      }
      x.fillStyle = on ? '#d4a017' : it.main ? '#2b3540' : '#1b222a'; rr(x, PAD, y + 6, W - 2 * PAD, ROW - 12, 12); x.fill();
      x.fillStyle = it.off ? '#56616c' : on ? '#111' : '#f2f4f6'; x.font = (it.main ? 'bold ' : '') + '26px system-ui,sans-serif'; x.textAlign = 'left'; x.fillText(it.t, PAD + 20, y + ROW / 2);
    });
    this.tex.needsUpdate = true;
  }
}
function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
