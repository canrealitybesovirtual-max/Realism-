// Cockpit visibility masks: which triangles of the car's exterior parts can be seen from the driver's seat.
// From inside, most of the body (doors, roof, bumpers, wheels, underside, engine bay) is hidden behind the
// cabin; on Quest the cockpit view draws only the visible triangles of each part (src/car/carModel.js
// cockpitCull) and hides parts with none. Rendered in headless Chromium from a grid of head positions
// covering the seat adjustment (src/ui/settings.js seatY / seatZ, src/xr/vr.js) and head movement in the
// headset, every face of a cube around each point, triangle ids read back; the seen set is then grown by
// two rings of neighbours (positions welded) so thin or sub-pixel slivers between samples stay in.
// The interior, steering wheel, controls and displays are always drawn whole (not masked).
//   node tools/build_cockpit_vis.cjs [fabia ...]      (from rally/, static server on :8811)
// Writes assets/cars/<id>_cockpit.json: { box, parts: { <mesh name>: { tris, seen, vis: base64 bitset } } }.
// Re-run after tools/build_cars.mjs changes a car (the runtime ignores a part whose triangle count differs).
const { createRequire } = require('module');
const { chromium } = createRequire((process.env.PW_ROOT || '/opt/node22/lib/node_modules') + '/')('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.BASE || 'http://localhost:8811';
const ids = process.argv.slice(2).length ? process.argv.slice(2) : ['fabia'];
// head box around the calibrated eye (m, car frame: x = left, y = up, z = forward)
const BOX = { x: [-0.26, 0.26], y: [-0.28, 0.3], z: [-0.35, 0.45] };
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage(); page.on('pageerror', e => console.log('page error', e.message));
  await page.goto(`${BASE}/index.html`);
  for (const id of ids) {
    const r = await page.evaluate(async ({ id, BOX }) => {
      const THREE = await import('three'), { GLTFLoader } = await import('three/addons/loaders/GLTFLoader.js'), { CARS } = await import('./src/car/carModel.js');
      const [gltf, info] = await Promise.all([new GLTFLoader().loadAsync(`./assets/cars/${id}.glb`), fetch(`./assets/cars/${id}.json`).then(x => x.json())]);
      const ALWAYS = /^(interior|sw|disp_|driver)/;   // drawn whole in the cockpit
      gltf.scene.updateMatrixWorld(true);
      const scene = new THREE.Scene(), glassScene = new THREE.Scene(), parts = []; let next = 1;
      gltf.scene.traverse(o => {
        if (!o.isMesh) return;
        const glass = /glass/.test(o.name) || /glass/.test(o.parent?.name || ''), masked = !ALWAYS.test(o.name) && !ALWAYS.test(o.parent?.name || '');
        const src = o.geometry, idx = src.index, n = idx ? idx.count / 3 : src.attributes.position.count / 3;
        const P = new Float32Array(n * 9), C = new Float32Array(n * 9), v = new THREE.Vector3();
        for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) {
          const i = idx ? idx.getX(t * 3 + k) : t * 3 + k; v.fromBufferAttribute(src.attributes.position, i).applyMatrix4(o.matrixWorld); P.set([v.x, v.y, v.z], (t * 3 + k) * 3);
          const id = masked ? next + t : 0; C.set([(id & 255) / 255, ((id >> 8) & 255) / 255, ((id >> 16) & 255) / 255], (t * 3 + k) * 3);
        }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3));
        // ids drawn with the side the game draws (paint and glass are front-sided there: their inner faces are culled)
        const front = /^(paint|glass)/.test(o.name) || /^(paint|glass)$/.test(o.parent?.name || '');
        (glass ? glassScene : scene).add(new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, side: front ? THREE.FrontSide : THREE.DoubleSide })));
        if (masked) { parts.push({ name: o.name, base: next, n, P }); next += n; }
      });
      const R = new THREE.WebGLRenderer({ antialias: false }); R.outputColorSpace = THREE.LinearSRGBColorSpace; R.toneMapping = THREE.NoToneMapping; R.autoClear = false;
      const S = 768, rt = new THREE.WebGLRenderTarget(S, S), buf = new Uint8Array(S * S * 4), seen = new Uint8Array(next);
      const cam = new THREE.PerspectiveCamera(90, 1, 0.01, 60), occl = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide });
      const F = [[1, 0, 0, 0, 1, 0], [-1, 0, 0, 0, 1, 0], [0, 1, 0, 0, 0, 1], [0, -1, 0, 0, 0, -1], [0, 0, 1, 0, 1, 0], [0, 0, -1, 0, 1, 0]];
      const e = CARS[id].eye, eye = new THREE.Vector3(info.sw.hub[0] + e[0], info.sw.hub[1] + e[1], info.sw.hub[2] + e[2]);   // model frame
      const read = () => { R.readRenderTargetPixels(rt, 0, 0, S, S, buf); for (let i = 0; i < S * S; i++) { const k = buf[i * 4] | (buf[i * 4 + 1] << 8) | (buf[i * 4 + 2] << 16); if (k) seen[k] = 1; } };
      const steps = a => [a[0], (a[0] + a[1]) / 2, a[1]];
      for (const dx of steps(BOX.x)) for (const dy of steps(BOX.y)) for (const dz of steps(BOX.z)) for (const f of F) {
        cam.position.set(eye.x + dx, eye.y + dy, eye.z + dz); cam.up.set(f[3], f[4], f[5]); cam.lookAt(cam.position.x + f[0], cam.position.y + f[1], cam.position.z + f[2]); cam.updateMatrixWorld();
        // every surface occludes from both sides (a panel blocks the view whichever way it faces), then the ids
        R.setRenderTarget(rt); R.setClearColor(0, 0); R.clear(); scene.overrideMaterial = occl; R.render(scene, cam); scene.overrideMaterial = null; R.render(scene, cam); read();
        R.clear(true, false, false); R.render(glassScene, cam); read();   // glass seen through other glass / over the opaque depth
      }
      // grow by two rings of neighbours (welded positions: seams split vertices)
      const out = {};
      for (const p of parts) {
        const key = i => `${Math.round(p.P[i * 3] * 2000)},${Math.round(p.P[i * 3 + 1] * 2000)},${Math.round(p.P[i * 3 + 2] * 2000)}`;
        const vt = new Map(); for (let t = 0; t < p.n; t++) for (let k = 0; k < 3; k++) { const q = key(t * 3 + k); let l = vt.get(q); if (!l) vt.set(q, l = []); l.push(t); }
        let vis = new Uint8Array(p.n), raw = 0; for (let t = 0; t < p.n; t++) raw += vis[t] = seen[p.base + t];
        for (let ring = 0; ring < 2; ring++) { const nv = vis.slice(); for (let t = 0; t < p.n; t++) if (vis[t]) for (let k = 0; k < 3; k++) for (const u of vt.get(key(t * 3 + k))) nv[u] = 1; vis = nv; }
        const bits = new Uint8Array(Math.ceil(p.n / 8)); let c = 0; for (let t = 0; t < p.n; t++) if (vis[t]) { bits[t >> 3] |= 1 << (t & 7); c++; }
        let s = ''; for (const b of bits) s += String.fromCharCode(b);
        out[p.name] = { tris: p.n, raw, seen: c, vis: btoa(s) };
      }
      return { box: BOX, parts: out };
    }, { id, BOX });
    const file = path.join(__dirname, '..', 'assets', 'cars', `${id}_cockpit.json`);
    fs.writeFileSync(file, JSON.stringify(r));
    let a = 0, s = 0; for (const [k, p] of Object.entries(r.parts)) { a += p.tris; s += p.seen; console.log(`${id} ${k.padEnd(10)} ${String(p.seen).padStart(6)} / ${p.tris}  (seen ${p.raw})`); }
    console.log(`${id}: ${s} of ${a} exterior triangles visible from the seat -> ${file}`);
  }
  await browser.close();
})();
