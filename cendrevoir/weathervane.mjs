// Cendrevoir: the gilded cockerel on the church cross (the coq gaulois that tops French spires). It turns on its rod to
// face into the wind (head upwind, the broad tail downwind), swinging on a damped spring with the gusts; under it a ball
// and the cardinal arms N, E, S, O. Wind from the shared wind uniform (wind.mjs uW: direction x / z, gust).
import { bakeParts } from './melt.mjs';
import { churchDims, CHURCH } from './plan.mjs';

export function makeWeathervane(THREE, scene, uW) {
  const D = churchDims(), x = CHURCH.x0 + D.T / 2, z = CHURCH.zc, y0 = D.spireTop + 3.4;   // the top of the iron cross
  const G = new THREE.Group(); G.position.set(x, y0, z); scene.add(G);
  const iron = new THREE.MeshLambertMaterial({ color: 0x2a2826 });
  const gilt = new THREE.MeshPhongMaterial({ color: 0xc69a34, specular: 0x8a6a2a, shininess: 70, side: THREE.DoubleSide });
  const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.03, 1.05, 6), iron); rod.position.y = 0.52; G.add(rod);
  const ball = new THREE.Mesh(new THREE.SphereGeometry(0.1, 10, 6), gilt); ball.position.y = 0.28; G.add(ball);
  // the cardinal arms (fixed): north is -z, east +x; a letter plate at each end
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 32; const g = cv.getContext('2d');
  g.fillStyle = '#c69a34'; g.font = 'bold 28px serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  ['N', 'E', 'S', 'O'].forEach((l, i) => g.fillText(l, 16 + i * 32, 17));
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const lm = new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.4, side: THREE.DoubleSide });
  for (const [k, ax, az] of [[0, 0, -1], [1, 1, 0], [2, 0, 1], [3, -1, 0]]) {
    const arm = new THREE.Mesh(new THREE.BoxGeometry(0.018, 0.018, 0.46), iron); arm.position.set(ax * 0.23, 0.56, az * 0.23); arm.rotation.y = Math.atan2(ax, az); G.add(arm);
    const pg = new THREE.PlaneGeometry(0.2, 0.2), uv = pg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setX(i, (k + uv.getX(i)) / 4);
    const p = new THREE.Mesh(pg, lm); p.position.set(ax * 0.5, 0.56, az * 0.5); p.rotation.y = Math.atan2(ax, az) + Math.PI / 2; G.add(p);
  }
  // the cockerel: a sheet-copper silhouette (head +x), turning on the rod
  const pts = [[0.02, 0], [0.11, 0], [0.06, 0.05], [0.045, 0.17], [0.14, 0.22], [0.24, 0.34], [0.27, 0.48], [0.3, 0.56], [0.31, 0.49], [0.345, 0.53],
    [0.36, 0.58], [0.44, 0.61], [0.36, 0.645], [0.35, 0.68], [0.37, 0.745], [0.33, 0.72], [0.32, 0.785], [0.285, 0.73], [0.26, 0.78], [0.24, 0.71],
    [0.21, 0.64], [0.17, 0.5], [0.08, 0.44], [-0.04, 0.44], [-0.12, 0.52], [-0.18, 0.74], [-0.24, 0.81], [-0.24, 0.68], [-0.34, 0.77], [-0.32, 0.62],
    [-0.45, 0.65], [-0.38, 0.5], [-0.48, 0.46], [-0.36, 0.38], [-0.43, 0.27], [-0.28, 0.3], [-0.16, 0.24], [-0.02, 0.17], [-0.01, 0.05], [-0.05, 0]];
  const sh = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a * 1.15, b * 1.15)));
  const cg = new THREE.ExtrudeGeometry(sh, { depth: 0.024, bevelEnabled: false }); cg.translate(-0.02, 0, -0.012);
  const cock = new THREE.Group(); cock.position.y = 1.02; G.add(cock);
  const body = new THREE.Mesh(cg, gilt); cock.add(body);
  const eye = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), iron); eye.position.set(0.36, 0.73, 0); eye.scale.z = 1.6; cock.add(eye);
  G.traverse(o => { if (o.isMesh) o.castShadow = true; });
  bakeParts(THREE, [G], { movers: [cock] });
  const rec = [0, 0, 0, 0, 0, 0]; let th = 0, w = 0, t = 0, init = false;
  function update(dt) {
    dt = Math.min(dt, 0.1); t += dt;
    const v = uW.value, gust = Math.min(1.4, uW.at(G.position.x, G.position.z, rec)[4]), tx = -v.y, tz = -v.z;                      // head upwind
    const tgt = Math.atan2(-tz, tx) + (0.12 + 0.3 * gust) * Math.sin(t * 0.83) * Math.sin(t * 0.31 + 1.7) + 0.05 * Math.sin(t * 3.1) * gust;
    if (!init) { th = tgt; init = true; }
    let d = tgt - th; d -= Math.round(d / (2 * Math.PI)) * 2 * Math.PI;
    w += (d * (2.2 + 4 * gust) - w * 1.6) * dt; th += w * dt;
    cock.rotation.y = th;
  }
  return { update, group: G, cock };
}
