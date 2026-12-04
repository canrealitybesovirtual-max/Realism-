// Multiplayer board: the lobby roster and the results of the current run, as a DOM overlay
// (desktop) and as a canvas panel mesh for VR (net.tick hangs it in the camera rig in front of
// the driver while the headset is on). B toggles it. Redrawn only when its text changes.
import * as THREE from 'three';
const W = 640, H = 720;
export class Board {
  constructor() {
    this.show = true; this.key = ''; this.data = { title: '', rows: [], foot: '' };
    if (typeof document === 'undefined') return;
    const el = this.el = document.createElement('div'); el.id = 'mpBoard';   // top left, under the pause menu button (#menuBtn)
    el.style.cssText = 'position:fixed;left:14px;top:54px;min-width:300px;max-width:min(460px,90vw);background:#0b0f13d9;border:1px solid #2b3540;border-radius:8px;padding:10px 12px;font:13px/1.45 ui-monospace,monospace;color:#e8eaed;pointer-events:none;z-index:4;white-space:pre';
    document.body.appendChild(el);
    const c = this.canvas = document.createElement('canvas'); c.width = W; c.height = H; this.ctx = c.getContext('2d');
    this.tex = new THREE.CanvasTexture(c); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.generateMipmaps = false; this.tex.minFilter = THREE.LinearFilter;
    // 0.42 x 0.47 m, 0.75 m in front of the eye and a little low: readable over the dash
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42 * H / W), new THREE.MeshBasicMaterial({ map: this.tex, transparent: true, depthTest: false, toneMapped: false }));
    this.mesh.position.set(0, -0.12, -0.75); this.mesh.rotation.x = -0.12; this.mesh.renderOrder = 999; this.mesh.visible = false; this.mesh.name = 'mpBoard';
  }
  // rows: array of [text, colour?]
  set(title, rows, foot = '') {
    const key = title + '\u0001' + rows.map(r => r[0] + (r[1] || '')).join('\u0002') + '\u0001' + foot;
    if (key === this.key) return; this.key = key; this.data = { title, rows, foot };
    if (!this.el) return;
    const esc = t => String(t).replace(/[&<>]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[ch]));
    this.el.innerHTML = `<div style="font:700 15px system-ui;color:#ffcf4a;margin-bottom:6px">${esc(title)}</div>` + rows.map(([t, c]) => `<div style="color:${c || '#e8eaed'}">${esc(t)}</div>`).join('') + (foot ? `<div style="color:#8d99a6;margin-top:6px;white-space:normal">${esc(foot)}</div>` : '');
    this.draw();
  }
  draw() {
    const x = this.ctx, d = this.data; x.clearRect(0, 0, W, H);
    x.fillStyle = 'rgba(11,15,19,0.88)'; x.strokeStyle = '#2b3540'; x.lineWidth = 4; rr(x, 2, 2, W - 4, H - 4, 18); x.fill(); x.stroke();
    x.fillStyle = '#ffcf4a'; x.font = '700 34px system-ui,sans-serif'; x.fillText(d.title, 24, 52, W - 48);
    x.font = '26px ui-monospace,monospace'; let y = 100;
    for (const [t, c] of d.rows) { if (y > H - 70) break; x.fillStyle = c || '#e8eaed'; x.fillText(t, 24, y, W - 48); y += 36; }
    if (d.foot) { x.fillStyle = '#8d99a6'; x.font = '22px system-ui,sans-serif'; wrap(x, d.foot, 24, H - 54, W - 48, 26); }
    this.tex.needsUpdate = true;
  }
  toggle() { this.show = !this.show; }
  update(xr) { if (this.el) this.el.style.display = this.show && !xr ? 'block' : 'none'; if (this.mesh) this.mesh.visible = this.show && !!xr; }
  dispose() { this.el?.remove(); this.mesh?.parent?.remove(this.mesh); this.tex?.dispose(); this.mesh?.geometry.dispose(); this.mesh?.material.dispose(); }
}
function rr(x, a, b, w, h, r) { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); }
function wrap(x, text, a, b, w, lh) { const words = text.split(' '); let line = '', y = b; for (const wd of words) { const t = line ? line + ' ' + wd : wd; if (x.measureText(t).width > w && line) { x.fillText(line, a, y); line = wd; y += lh; } else line = t; } if (line) x.fillText(line, a, y); }
