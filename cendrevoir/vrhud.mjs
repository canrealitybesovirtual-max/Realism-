// Cendrevoir: words in the headset. The prompts, the place name and the clock are page elements on a computer and a phone,
// and a page is not drawn in VR: on a Quest nobody ever saw "E: open the door", a price, a refusal or where they were.
// Two small plates float before you instead: the message low in the view, and up above it, for a few seconds when it
// changes, the name of the place with the day, the time and your money. Each is a canvas painted only when its words change.
export function makeVrHud(THREE, camera) {
  const plate = (w, px, py, big) => {
    const W = 1024, H = big ? 112 : 150, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const cx = cv.getContext('2d');
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.generateMipmaps = false; tex.minFilter = THREE.LinearFilter;
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w * H / W), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, fog: false, toneMapped: false }));
    m.renderOrder = 1002; m.frustumCulled = false; m.visible = false; m.position.set(0, px, py); m.rotation.x = -Math.atan2(px, -py) * 0.8; camera.add(m);
    const paint = (a, b) => { cx.clearRect(0, 0, W, H); cx.textAlign = 'center'; cx.textBaseline = 'middle';
      const fit = (t, s, max) => { do cx.font = `600 ${s}px system-ui,sans-serif`; while (cx.measureText(t).width > max && (s -= 2) > 20); return cx.measureText(t).width; };
      let s = 44; const wa = fit(a, s, W - 60), fa = cx.font, wb = b ? fit(b, 34, W - 60) : 0, fb = cx.font, bw = Math.max(wa, wb) + 56;
      cx.fillStyle = 'rgba(20,24,28,.72)'; cx.beginPath(); cx.roundRect((W - bw) / 2, 2, bw, H - 4, 20); cx.fill();
      cx.fillStyle = '#f1ede4'; cx.font = fa; cx.fillText(a, W / 2, b ? H * 0.32 : H / 2); if (b) { cx.fillStyle = '#c9d2d8'; cx.font = fb; cx.fillText(b, W / 2, H * 0.72); } tex.needsUpdate = true; };
    return { m, paint, text: '', k: 0 };
  };
  const low = plate(0.62, -0.25, -0.9, true), top = plate(0.5, 0.27, -0.9, false); let place = '', shown = 0;
  const ease = (p, want, dt) => { p.k += Math.max(-dt * 4, Math.min(dt * 6, want - p.k)); p.m.material.opacity = p.k; p.m.visible = p.k > 0.01; };
  return { low, top, update(dt, on, msg, live, where, clock) {
    if (!on) { if (low.m.visible || top.m.visible) { low.k = top.k = 0; low.m.visible = top.m.visible = false; } place = ''; return; }
    if (live && msg && msg !== low.text) { low.text = msg; low.paint(msg); }
    ease(low, live && msg ? 1 : 0, dt);
    if (where !== place) { place = where; shown = 4.5; top.paint(where, clock); }
    shown -= dt; ease(top, shown > 0 ? 1 : 0, dt);
  } };
}
