// Stage map board: the loading screen's map (route, splits, numbered slow corners, elevation profile)
// with the loading progress, as a world-space panel (canvas texture) for the headset and the pre-stage.
//   VR loading: the session starts at the click and a tiny scene with this board, 1.5 m in front of the
//   head, is drawn until the stage loop takes over (startVRLoading); the headset never shows black.
//   Pre-stage (desktop and VR): the same board stands on a post beside the car while the far parts of
//   the stage stream in; it says when the stage is ready to start.
import * as THREE from 'three';
import { drawStageMap } from './map.js';

const W = 1280, H = 800, SIZE = 1.28;   // canvas px, panel width (m): 1 mm per px
const COL = { bg: '#0b0f14', ink: '#eef1f4', ink2: '#b8c2cc', mute: '#7c8996', line: '#26313c', acc: '#ffc21a', acc2: '#ff5a36', ok: '#3ecf6e' };
const LEGEND = [['#3ecf6e', 'Start'], ['#58a6ff', 'Splits (timed)'], ['#ff5a4f', 'Finish, hairpins'], ['#ff7b3a', 'Grade 1 corners'], ['#ffb23a', 'Grade 2'], ['#ffd84a', 'Grade 3']];

export class MapBoard {
  constructor() {
    this.cv = document.createElement('canvas'); this.cv.width = W; this.cv.height = H;
    this.tex = new THREE.CanvasTexture(this.cv); this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 4;
    const mat = new THREE.MeshBasicMaterial({ map: this.tex, toneMapped: false, fog: false });
    this.panel = new THREE.Mesh(new THREE.PlaneGeometry(SIZE, SIZE * H / W), mat); this.panel.name = 'map-board';
    this.group = new THREE.Group(); this.group.add(this.panel);
    this.title = 'Loading stage'; this.meta = ''; this.frac = 0; this.step = ''; this.status = ''; this.m = null; this.mapCv = null; this.t = 0;
    this.draw();
  }
  info(title, meta) { this.title = title; this.meta = meta; this.draw(); }
  map(m) {
    this.m = m; const c = this.mapCv = document.createElement('canvas'); c.width = 560; c.height = 520;
    drawStageMap(c, m); this.draw();
  }
  // progress 0..1, the step being loaded, a status line (pre-stage: what to do)
  progress(frac, step, status = this.status) {
    if (Math.abs(frac - this.frac) < 0.004 && step === this.step && status === this.status) return;
    this.frac = frac; this.step = step; this.status = status;
    const now = performance.now(); if (now - this.t < 120 && frac < 1) { this.dirty = true; return; }   // at most ~8 redraws a second
    this.draw();
  }
  tick() { if (this.dirty && performance.now() - this.t >= 120) this.draw(); }
  draw() {
    this.t = performance.now(); this.dirty = false;
    const x = this.cv.getContext('2d'), L = 430;
    x.fillStyle = COL.bg; x.fillRect(0, 0, W, H);
    x.strokeStyle = COL.acc; x.lineWidth = 8; x.beginPath(); x.moveTo(0, 4); x.lineTo(W, 4); x.stroke();   // accent strip
    x.fillStyle = COL.ink; x.textBaseline = 'top'; x.textAlign = 'left';
    x.font = 'italic 900 40px system-ui,sans-serif'; wrap(x, this.title.toUpperCase(), 36, 40, L - 50, 44, 2);
    x.font = '500 24px system-ui,sans-serif'; x.fillStyle = COL.ink2; x.fillText(this.meta, 36, 140);
    // progress bar
    x.fillStyle = '#1d2630'; round(x, 36, 192, L - 60, 14, 7); x.fill();
    const g = x.createLinearGradient(36, 0, L - 24, 0); g.addColorStop(0, COL.acc); g.addColorStop(1, COL.acc2);
    x.fillStyle = this.frac >= 1 ? COL.ok : g; round(x, 36, 192, Math.max(14, (L - 60) * Math.min(1, this.frac)), 14, 7); x.fill();
    x.font = '700 26px system-ui,sans-serif'; x.fillStyle = COL.ink; x.fillText(this.frac >= 1 ? 'Stage ready' : `${Math.round(this.frac * 100)} %  ${this.step}`, 36, 222);
    if (this.status) { x.font = '600 24px system-ui,sans-serif'; x.fillStyle = this.frac >= 1 ? COL.ok : COL.acc; wrap(x, this.status, 36, 268, L - 60, 30, 4); }
    if (this.m) {
      x.font = '500 21px ui-monospace,monospace'; x.fillStyle = COL.ink2;
      x.fillText(`${this.m.corners.length} slow corners`, 36, 410); x.fillText(`${Math.round(this.m.maxY - this.m.minY)} m height range`, 36, 438);
    }
    x.font = '500 22px system-ui,sans-serif';
    LEGEND.forEach(([c, t], i) => { const y = 500 + i * 40; x.fillStyle = c; x.beginPath(); x.arc(48, y + 11, 10, 0, 7); x.fill(); x.fillStyle = COL.ink2; x.fillText(t, 70, y); });
    // the map, scaled into the right side
    x.fillStyle = '#080b0f'; round(x, L, 24, W - L - 24, H - 48, 18); x.fill(); x.strokeStyle = COL.line; x.lineWidth = 2; x.stroke();
    if (this.mapCv) x.drawImage(this.mapCv, L + 8, 32, W - L - 40, H - 64);
    else { x.font = '600 26px system-ui,sans-serif'; x.fillStyle = COL.mute; x.textAlign = 'center'; x.fillText('Building the road…', (L + W) / 2, H / 2); }
    this.tex.needsUpdate = true;
  }
  // a post and a back so it stands as a board in the world (pre-stage)
  standing() {
    if (this.post) return this.group;
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a3138, roughness: 0.7, metalness: 0.3 });
    const h = SIZE * H / W, back = new THREE.Mesh(new THREE.BoxGeometry(SIZE + 0.06, h + 0.06, 0.03), mat); back.position.z = -0.02;
    this.post = new THREE.Mesh(new THREE.BoxGeometry(0.08, 1.2, 0.08), mat); this.post.position.set(0, -h / 2 - 0.55, -0.04);
    this.group.add(back, this.post); return this.group;
  }
  dispose() { this.group.removeFromParent(); this.group.traverse(o => { o.geometry?.dispose(); o.material?.dispose?.(); }); this.tex.dispose(); }
}
function round(x, X, Y, w, h, r) { x.beginPath(); x.roundRect ? x.roundRect(X, Y, w, h, r) : x.rect(X, Y, w, h); }
function wrap(x, text, X, Y, maxW, lh, maxLines) {
  const words = String(text).split(' '); let line = '', n = 0;
  for (const w of words) { const t = line ? line + ' ' + w : w; if (x.measureText(t).width > maxW && line) { x.fillText(line, X, Y + n * lh); line = w; if (++n >= maxLines) return; } else line = t; }
  if (line) x.fillText(line, X, Y + n * lh);
}

// VR: start the session now and show the board in front of the head until stop(); returns null when no
// session (no headset / refused: the stage loads on the desktop and offers an Enter VR button).
export async function startVRLoading(renderer, xrReq, board, foveation = 0) {
  const s = xrReq ? await xrReq : null; if (!s) return null;
  renderer.xr.setFoveation(foveation);
  try { await renderer.xr.setSession(s); } catch (e) { console.warn('VR setSession (loading)', e); return null; }
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x05070a);
  const cam = new THREE.PerspectiveCamera(70, 1, 0.05, 50);
  board.group.position.set(0, -0.12, -1.5); scene.add(board.group);   // 'local' space: origin = the head at session start
  const floor = new THREE.Mesh(new THREE.RingGeometry(0.4, 6, 48, 1), new THREE.MeshBasicMaterial({ color: 0x141b22, toneMapped: false })); floor.rotation.x = -Math.PI / 2; floor.position.y = -1.6; scene.add(floor);   // a floor ring: something steady to stand on
  const L = { scene, cam, board, session: s,
    render() { board.tick(); renderer.render(scene, cam); },
    stop() { scene.remove(board.group); floor.geometry.dispose(); floor.material.dispose(); } };
  renderer.setAnimationLoop(() => L.render());
  return L;
}
