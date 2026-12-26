// What the tools that drive the real game have in common: the browser, and helpers that are put into the page.
import { createRequire } from 'node:module';
import sharp from 'sharp';
export const pw = createRequire('/opt/node-tools/')('playwright');
export const FLAGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio', '--js-flags=--expose-gc'];

/** In the page: `g` is the game (`?dev`), stopped, with what tools/play.mjs says at its top. */
export function helpers() {
  const g = (window.g = window.__rats);
  g.stop();
  let free = null;
  const cam = g.stage.camera,
    V = cam.position.constructor,
    h = new V(),
    sim = g.simulate.bind(g);
  const hold = () => {
    if (free) {
      cam.position.copy(free.eye);
      cam.fov = free.fov;
      cam.updateProjectionMatrix();
      cam.lookAt(free.at);
      cam.updateMatrixWorld();
      g.stage.setFocus(free.focus);
    }
  };
  g.simulate = dt => {
    sim(dt);
    hold();
  };
  g.run = (s, each) => {
    for (let i = 0, n = Math.round(s * 60); i < n; i++) {
      g.simulate(1 / 60);
      each?.(i / 60);
    }
  };
  g.see = (n = 3) => {
    hold();
    for (let i = 0; i < n; i++) {
      if (free) for (const [id, rt] of g.minds.runtimes) g.views.get(id).update(rt, 1, 0, cam, x => g.views.get(x) ?? null);
      g.draw(0.1);
    }
  };
  g.look = (eye, at, fov = 45, focus = null) => {
    free = eye ? { eye: new V(...eye), at: new V(...at), fov, focus } : null;
    hold();
  };
  g.near = (id, dist = 0.3, az = 0.6, el = 0.2, fov = 40) => {
    const f = g.minds.runtimes.get(id).body.fwd;
    g.views.get(id).headPos(h);
    const t = Math.atan2(f.x, f.z) + az;
    g.look(
      [h.x + Math.sin(t) * Math.cos(el) * dist, h.y + Math.sin(el) * dist, h.z + Math.cos(t) * Math.cos(el) * dist],
      [h.x - f.x * 0.05, h.y - 0.01, h.z - f.z * 0.05],
      fov,
      dist,
    );
  };
  g.wire = on => {
    g.world.materials.wire.visible = on;
  };
  g.hud = on => {
    document.getElementById('ui').style.visibility = on ? '' : 'hidden';
  };
  g.rat = patch => {
    const src = Object.values(g.state.rats)[0],
      r = Object.assign(structuredClone(src), { id: `r${g.state.next++}`, learn: null, bonds: {}, places: [] }, patch);
    g.state.rats[r.id] = r;
    g.bus.emit('changed', { what: 'rats' });
    return r.id;
  };
}

/** Pictures of one size side by side. */
export const sheet = (file, cells, w, h, cols) =>
  sharp({ create: { width: Math.min(cols, cells.length) * w, height: Math.ceil(cells.length / cols) * h, channels: 3, background: '#111' } })
    .composite(cells.map((input, i) => ({ input, left: (i % cols) * w, top: Math.floor(i / cols) * h })))
    .jpeg({ quality: 88 })
    .toFile(file);
