// What a rally cabin has and the GLB leaves out, for the view from the seats (never drawn in the chase view), as one mesh:
// foam sleeves, slit lengthwise and held by narrow black cable ties, over the cage tubes near the driver's head (the GLB's
// tubes are 6- to 8-sided), the switch plate in the middle of the dash with its two safety signs, turned
// bezels with louvres over the roof scoop's outlets, and under the dash, where the GLB shows a bare black sheet:
// a painted firewall with pressed ribs, the wiring loom, control boxes with their plugs, the brake fluid reservoirs and
// two braided hoses. Plus the instruments: the driver's display, the co-driver's trip meter and the screen of the
// GLB's stage computer, all drawn on one canvas (one more mesh in place of the GLB's two display quads).
//   cabinKit(material) -> Mesh         instruments() -> { meshes: [housings geometry is in the kit], screen: Mesh, draw(s), glow }
// Model frame: metres, x = left, y = up (ground 0), z = forward. Places measured from fabia.glb.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0);
const C = { black: [.03, .031, .033], foam: [.045, .046, .05], tie: [.016, .016, .017], strap: [.5, .5, .48], paint: [.42, .43, .44], alu: [.45, .46, .47], anod: [.05, .055, .065], red: [.5, .03, .02], blue: [.03, .1, .42], yellow: [.62, .42, .03], loom: [.035, .034, .036], plug: [.09, .09, .095], fluid: [.55, .46, .24], label: [.7, .7, .68] };
const paint = (g, c) => { const n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set(c, i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g.index ? g : g.setIndex([...Array(n).keys()]); };
// a frame with +z along n, +y as near `up` as it gets
const frame = (p, n, up = UP) => { const z = n.clone().normalize(), x = V().crossVectors(up, z).normalize(); return new THREE.Matrix4().makeBasis(x, V().crossVectors(z, x), z).setPosition(p); };
// a box with chamfered edges: the edges catch the light, as moulded and milled parts do
function box(w, h, d, c, r = .0025) {
  if (r <= .001) return paint(new THREE.BoxGeometry(w, h, d), c);   // a chamfer nobody can see: 12 triangles in place of 44
  const P = [], S = [w / 2, h / 2, d / 2], pt = (s, a) => s.map((k, i) => k * (S[i] - (i === a ? 0 : r)));   // corner s, on the face across axis a
  const tri = (a, b, e) => { const n = V().crossVectors(V(...b).sub(V(...a)), V(...e).sub(V(...a))); if (n.dot(V(...a).add(V(...b)).add(V(...e))) < 0) P.push(...a, ...e, ...b); else P.push(...a, ...b, ...e); };
  const quad = (a, b, e, f) => { tri(a, b, e); tri(a, e, f); };
  for (let a = 0; a < 3; a++) { const u = (a + 1) % 3, v = (a + 2) % 3;
    for (const s of [-1, 1]) { const k = (i, j) => { const q = []; q[a] = s; q[u] = i; q[v] = j; return pt(q, a); }; quad(k(-1, -1), k(1, -1), k(1, 1), k(-1, 1)); }
    for (const i of [-1, 1]) for (const j of [-1, 1]) { const k = (t, ax) => { const q = []; q[a] = t; q[u] = i; q[v] = j; return pt(q, ax); }; quad(k(-1, u), k(1, u), k(1, v), k(-1, v)); } }
  for (const i of [-1, 1]) for (const j of [-1, 1]) for (const k of [-1, 1]) tri(pt([i, j, k], 0), pt([i, j, k], 1), pt([i, j, k], 2));
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return paint(g, c);
}
const cyl = (r, l, c, n = 14, r2 = r) => paint(new THREE.CylinderGeometry(r2, r, l, n), c);
const tube = (pts, r, c, n = 24, m = 7) => paint(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(p => V(...p))), n, r, m), c);
const ring = (R, r, c, n = 26, m = 6) => paint(new THREE.TorusGeometry(R, r, m, n), c);

function kitGeometry() {
  const G = [], add = (g, M) => { if (M) g.applyMatrix4(M); G.push(g); };
  // ---- foam sleeves: a to b round the tube. The foam is a little uneven, cut square at its ends, slit along one side (toward
  // `slit`), and pinched by a cable tie every ~13 cm: rows of vertices stand where the pinch begins, under both edges of the
  // strap and where it ends, and the strap (4 mm wide, 1 mm thick) is laid on that very surface, so it is even all round.
  const sleeve = (a, b, r, slit) => {
    const A = V(...a), B = V(...b), l = A.distanceTo(B), T = Math.round(l / .13), M = new THREE.Matrix4().compose(A.clone().add(B).multiplyScalar(.5), new THREE.Quaternion().setFromUnitVectors(UP, B.clone().sub(A).normalize()), V(1, 1, 1));
    const s0 = V(...slit).transformDirection(M.clone().invert()), th0 = Math.atan2(s0.z, s0.x), NA = 16, W = .0022;
    const skin = (y, th) => 1 + .016 * Math.sin(th * 2 + y * 23) + .012 * Math.sin(th * 3 - y * 41 + 1);
    // around: the slit (its two lips and its bottom), then even steps; along: [y, radius, shade]
    const ring = [[-.05, .985, .8], [0, .87, .3], [.05, .985, .8]]; for (let i = 1; i < NA; i++) ring.push([i / NA * Math.PI * 2, 1, 1]);
    const rows = [[0, .62, .5], [0, .93, .8], [.007, 1, 1]], ties = [];
    for (let i = 0; i < T; i++) { const y = (i + .5) / T * l; ties.push(y); rows.push([y - .013, 1, 1], [y - W, .925, .6], [y + W, .925, .6], [y + .013, 1, 1]); if (i < T - 1) rows.push([y + l / T / 2, 1.012, 1]); }
    rows.push([l - .007, 1, 1], [l, .93, .8], [l, .62, .5]);
    const at = (y, th, k) => { const q = r * k * skin(y, th); return [Math.cos(th0 + th) * q, y - l / 2, Math.sin(th0 + th) * q]; };
    const mesh = (rows, col, ring) => { const P = [], K = [], I = [], n = ring.length; for (const [y, k, sh] of rows) for (const [th, kr, sr] of ring) { P.push(...at(y, th, k * kr)); const c = sh * sr; K.push(col[0] * c, col[1] * c, col[2] * c); }
      for (let j = 0; j + 1 < rows.length; j++) for (let i = 0; i < n; i++) { const p = j * n + i, q = j * n + (i + 1) % n; I.push(p, p + n, q, q, p + n, q + n); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(K, 3)); g.setIndex(I); g.computeVertexNormals(); add(g, M); };
    const hoop = Array.from({ length: NA }, (_, i) => [i / NA * Math.PI * 2, 1, 1]); mesh(rows, C.foam, ring);
    for (const y of ties) { mesh([[y - .0024, .925, 1], [y, .925 + .0014 / r, 1], [y + .0024, .925, 1]], C.tie, hoop);
      const h = box(.005, .0042, .0058, C.black, .0008), th = .55; h.rotateY(-th0 - th).translate(...at(y, th, .925 + .003 / r)); add(h, M); }   // the clasp, beside the slit
  };
  for (const s of [1, -1]) {
    const o = s < 0 ? -.003 : 0;   // the cage sits a little off centre
    sleeve([.5125 * s, 1.287, .205], [.494 * s, 1.342, -.27], .031, [-s, -.6, 0]);          // side rail, over the door
    sleeve([.4785 * s + o, 1.2955, .1985], [.2815 * s + o, 1.3689, -.128], .0245, [-s, -.8, 0]);   // roof diagonal, two pieces: the tube bends
    sleeve([.289 * s + o, 1.3588, -.114], [.2135 * s + o, 1.3648, -.24], .0262, [-s, -.8, 0]);
    sleeve([.528 * s + o, 1.222, .324], [.568 * s + o, .93, .489], .0245, [-s, 0, -.4]);            // the tube down to the dash, beside the screen
  }
  // ---- roof scoop outlets: a turned bezel, louvres behind it
  for (const [p, n, r] of [[[.1215, 1.3235, .1491], [.402, -.915, -.024], .0415], [[.1169, 1.3508, .0446], [.557, -.576, -.598], .041], [[-.123, 1.3335, .091], [-.51, -.792, -.335], .0455]]) {
    const M = frame(V(...p), V(...n), V(0, 0, 1));
    add(ring(r + .0015, .0052, C.black), M.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, .001)));
    const inner = new THREE.CylinderGeometry(r, r * .9, .02, 28, 1, true).rotateX(Math.PI / 2).translate(0, 0, -.009); inner.index.array.reverse(); inner.attributes.normal.array.forEach((v, i, a) => { a[i] = -v; }); add(paint(inner, C.black), M);
    for (let i = -2; i <= 2; i++) { const y = i * r * .36, w = 2 * Math.sqrt(r * r - y * y) * .97, b = box(w, .0022, .013, C.plug, .0006); b.rotateX(-.6).translate(0, y, -.008); add(b, M); }
    add(cyl(.006, .006, C.plug, 12).rotateX(Math.PI / 2), M);
  }
  // ---- switch plate in the middle of the dash: starter, three toggles (one under a red guard), the extinguisher's red button,
  // and the two signs the rules ask for beside them: a white E in a red ring, a red flash on a blue triangle
  { const M = frame(V(-.003, .884, .5585), V(0, .57, -.82)), at = (g, x, y, z) => { g.translate(x, y, z + .004); add(g, M); }, pin = (r, h, c, n) => cyl(r, h, c, n).rotateX(Math.PI / 2);
    add(box(.156, .062, .008, C.plug, .0015), M); for (const x of [-1, 1]) for (const y of [-1, 1]) at(pin(.0028, .002, C.alu, 6), x * .072, y * .025, .001);
    at(pin(.0105, .004, C.alu, 14), -.054, .007, .002); at(pin(.0078, .009, C.black, 14), -.054, .007, .0045);
    for (let i = 0; i < 3; i++) { const x = -.027 + i * .02; at(pin(.0048, .004, C.alu, 6), x, .006, .002); const l = pin(.0019, .016, C.alu, 5); l.translate(0, 0, .008).rotateX(i === 1 ? .45 : -.45); at(l, x, .006, .003); at(box(.013, .0032, .0006, C.label, 0), x, -.008, .0003); }
    { const g = box(.012, .024, .003, C.red, 0); g.rotateX(-.5); at(g, .013, .014, .011); }
    at(pin(.0045, .008, C.alu, 8), .044, .011, .004); at(pin(.0105, .006, C.red, 16), .044, .011, .011);
    at(pin(.0098, .0008, C.red, 18), .034, -.0165, .0004); at(pin(.0079, .0012, C.label, 18), .034, -.0165, .0006); at(box(.0016, .0092, .0006, C.red, 0), .0316, -.0165, .0014); for (const y of [-1, 0, 1]) at(box(.0056, .0016, .0006, C.red, 0), .0342, -.0165 + y * .0038, .0014);
    at(pin(.0125, .0008, C.label, 3).rotateZ(Math.PI), .058, -.0185, .0004); at(pin(.0104, .0012, C.blue, 3).rotateZ(Math.PI), .058, -.0185, .0006); { const f = box(.0018, .0085, .0006, C.red, 0); f.rotateZ(-.4); at(f, .058, -.0175, .0014); }
    at(box(.03, .0035, .0006, C.label, 0), -.054, -.013, .0003); }
  // ---- firewall: painted sheet with pressed ribs, 12 mm before the GLB's black one (z .832 at y .40 to .871 at y .70)
  const fz = y => .782 + y * .126 - .012, wall = (x0, x1, y0, y1) => { const g = new THREE.PlaneGeometry(1, 1, Math.round((x1 - x0) * 70), 7).rotateY(Math.PI), p = g.attributes.position;
    for (let i = 0; i < p.count; i++) { const x = x0 + (p.getX(i) + .5) * (x1 - x0), y = y0 + (p.getY(i) + .5) * (y1 - y0), rib = Math.max(0, Math.cos((x - x0) / .115 * Math.PI * 2)) ** 3 * THREE.MathUtils.smoothstep(Math.min(y - y0 - .04, y1 - .05 - y), 0, .02); p.setXYZ(i, x, y, fz(y) - .007 * rib); }
    g.computeVertexNormals(); add(paint(g, C.paint)); };
  wall(-.62, .13, .36, .80); wall(.13, .62, .36, .80);
  const on = (x, y, out = .02) => frame(V(x, y, fz(y) - out), V(0, .125, -1));   // standing on the firewall, facing the seats
  // control boxes: finned aluminium cases, plugs with coloured locks on their lower edge
  const ecu = (x, y, w, h, c, locks) => { const M = on(x, y); add(box(w, h, .034, c, .003), M);
    for (let i = 0; i < 7; i++) { const f = box(w * .9, .004, .006, c, .001); f.translate(0, h * (.36 - i * .1), .0195); add(f, M); }
    const L = box(w * .34, h * .16, .001, C.label, .0003); L.translate(w * .25, -h * .36, .0175); add(L, M);
    locks.forEach((k, i) => { const q = box(.034, .024, .022, C.plug, .002); q.translate((i - (locks.length - 1) / 2) * .044, -h / 2 - .011, .002); add(q, M); const t = box(.02, .005, .004, k, .001); t.translate((i - (locks.length - 1) / 2) * .044, -h / 2 - .01, .014); add(t, M); });
    for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const b = cyl(.0045, .008, C.alu, 8).rotateX(Math.PI / 2); b.translate(i * (w / 2 - .008), j * (h / 2 - .008), .019); add(b, M); } };
  ecu(-.335, .665, .17, .115, C.anod, [C.red, C.yellow, C.blue]);
  ecu(-.165, .60, .105, .125, C.alu, [C.yellow, C.yellow]);
  // relays and fuses on a carrier beside them
  { const M = on(-.475, .60, .014); add(box(.05, .15, .012, C.black), M); for (let i = 0; i < 5; i++) { const r = box(.024, .021, .022, i % 2 ? C.plug : C.black, .002); r.translate(-.009, .056 - i * .028, .016); add(r, M); const f = box(.007, .012, .012, [C.red, C.blue, C.yellow, C.red, C.label][i], .001); f.translate(.015, .056 - i * .028, .012); add(f, M); } }
  // loom: a taped trunk along the top of the firewall, branches down to every plug, ties
  const z0 = y => fz(y) - .026;
  add(tube([[-.53, .70, .76], [-.46, .752, z0(.75)], [-.25, .758, z0(.75)], [0, .75, z0(.75) - .01], [.2, .757, z0(.75)], [.42, .748, z0(.75)], [.53, .69, .77]], .011, C.loom, 28, 7));
  add(tube([[-.5, .72, .79], [-.3, .737, z0(.73) - .006], [-.05, .728, z0(.73)], [.12, .738, z0(.73) - .004], [.3, .735, z0(.73)]], .006, C.loom, 20, 5));
  for (const x of [-.4, -.3, -.2, -.1, .05, .18, .3]) { const t = ring(.0125, .0016, C.strap, 10, 4); t.rotateY(Math.PI / 2).translate(x, .7555, z0(.75) - .001); add(t); }
  for (const [x, y, dx] of [[-.379, .583, -.03], [-.335, .583, .02], [-.291, .583, .05], [-.187, .513, -.04], [-.143, .513, .03]]) add(tube([[x, y, z0(y)], [x + dx * .3, y - .035, z0(y) - .012], [x + dx + .03, y - .01, z0(y) - .02], [x + dx + .035, y + .09, z0(y + .09) - .03], [x + dx * 1.2 + .03, .75, z0(.75)]], .0042, C.loom, 14, 5));
  for (const [c, dx] of [[C.red, 0], [C.yellow, .007], [C.blue, .014], [C.label, .021]]) add(tube([[-.475 + dx, .515, z0(.52) + .01], [-.47 + dx, .47, z0(.47) - .004], [-.43 + dx * .5, .44, z0(.44)], [-.40 + dx * .4, .37, z0(.37) + .01]], .0019, c, 10, 4));
  // brake / clutch fluid reservoirs over the pedals, two braided hoses to the floor
  for (let i = 0; i < 3; i++) { const x = .2 + i * .058, M = new THREE.Matrix4().makeTranslation(x, .668, fz(.66) - .036); add(cyl(.0215, .062, C.fluid, 18), M); const k = cyl(.0245, .016, C.black, 18); k.translate(0, .038, 0); add(k, M); const m = box(.03, .006, .036, C.alu, .001); m.translate(0, -.034, .016); add(m, M); add(tube([[x, .636, fz(.66) - .036], [x + .004, .60, fz(.6) - .034], [x - .01 + i * .01, .54, fz(.54) - .012]], .0042, C.black, 10, 6)); }
  for (const [x, c] of [[-.035, C.blue], [-.062, C.red]]) { add(tube([[x, .70, fz(.7) - .012], [x - .003, .60, fz(.6) - .03], [x - .012, .47, fz(.47) - .034], [x - .01, .37, fz(.37) - .02]], .0085, C.alu, 14, 8)); for (const y of [.69, .385]) { const f = cyl(.0125, .026, c, 6); f.translate(x - (y < .5 ? .01 : 0), y, fz(y) - (y < .5 ? .022 : .013)); add(f); } }
  // ---- instrument housings (the screens themselves: instruments())
  for (const S of SCREENS) if (S.box) { const M = frame(V(...S.p), V(...S.n)), [w, h] = S.box; const b = box(w, h, .026, C.black, .004); b.translate(0, S.dy || 0, -.0145); add(b, M);
    if (S.keys) for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const k = box(.011, .009, .004, C.plug, .001); k.translate(s * (w / 2 - .0105), .018 - i * .018, .0005); add(k, M); }
    if (S.stalk) { const k = box(w * .5, .03, .05, C.black, .004); k.translate(0, -.01, -.045); add(k, M); } }
  const g = mergeGeometries(G.map(g => { g.deleteAttribute('uv'); return g; })); g.computeBoundingSphere(); return g;
}

// p: centre, n: facing, s: size of the lit area, uv: its rectangle on the 256 x 256 canvas
const SCREENS = [
  { p: [.3235, .8765, .532], n: [0, .36, -.93], s: [.116, .0652], uv: [0, 0, 256, 144], box: [.134, .083], stalk: true },           // driver: on the column, seen between the rim and the hub
  { p: [-.3, .885, .540], n: [.12, .42, -.9], s: [.094, .0529], uv: [0, 146, 128, 72], box: [.142, .072], keys: true },       // co-driver's trip meter on the dash
  { p: [-.0329, .5858, .4955], n: [0, .38, -.925], s: [.1005, .0545], uv: [128, 146, 128, 72] },                             // the GLB's stage computer on the tunnel
];

export function cabinKit(material) { const m = new THREE.Mesh(kitGeometry(), material); m.name = 'cabin-kit'; m.receiveShadow = true; m.castShadow = false; return m; }

// ---- instruments: one canvas, three screens. draw({ rpm, gear, kmh, trip (m), avg (km/h), temp }) repaints when a digit changes
export function instruments() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const x = c.getContext('2d'), t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const g = mergeGeometries(SCREENS.map(({ p, n, s, uv: [u, v, w, h] }) => { const q = new THREE.PlaneGeometry(...s), a = q.attributes.uv; for (let i = 0; i < 4; i++) a.setXY(i, (u + a.getX(i) * w) / 256, 1 - (v + (1 - a.getY(i)) * h) / 256); return q.applyMatrix4(frame(V(...p), V(...n))).translate(0, 0, 0); }));
  // a lit screen has its own brightness: drawn as it is on the canvas on Quest, and divided by the exposure where a post
  // pass applies one (PC), or it would burn out white at night
  const uK = { value: 1 }, m = new THREE.MeshBasicMaterial({ map: t });
  m.onBeforeCompile = sh => { sh.uniforms.uK = uK; sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uK;').replace('#include <tonemapping_fragment>', '#ifndef TONE_MAPPING\n gl_FragColor.rgb *= uK;\n#endif'); };
  m.customProgramCacheKey = () => 'screens1';
  const mesh = new THREE.Mesh(g, m); mesh.name = 'instruments';
  const F = 'ui-monospace, "DejaVu Sans Mono", Menlo, monospace', text = (s, px, py, size, col, align = 'left') => { x.font = `bold ${size}px ${F}`; x.fillStyle = col; x.textAlign = align; x.fillText(s, px, py); };
  let last = '';
  return { mesh, setExposure(e) { uK.value = .8 / Math.max(e, .05); },
    draw(s) {
      const f = Math.min(1, Math.max(0, (s.rpm - 4200) / 3200)), leds = Math.round(f * 12), km = (s.trip / 1000).toFixed(2), key = [s.gear, leds, Math.round(s.rpm / 100), Math.round(s.kmh), km, Math.round(s.avg)].join();
      if (key === last) return; last = key; x.textBaseline = 'alphabetic';
      x.fillStyle = '#05080b'; x.fillRect(0, 0, 256, 256);
      // driver: shift lights, rev bar, gear, speed, trip, temperatures
      for (let i = 0; i < 12; i++) { x.fillStyle = i < leds ? (f > .97 ? '#4a7dff' : i < 5 ? '#27e04a' : i < 9 ? '#ffb400' : '#ff2a1c') : '#161c20'; x.beginPath(); x.arc(18 + i * 20, 11, 6.5, 0, 7); x.fill(); }
      const bar = Math.min(1, s.rpm / 8000); x.fillStyle = '#1b242a'; x.fillRect(8, 24, 240, 13); x.fillStyle = f > .9 ? '#ff3a24' : '#39c6e8'; x.fillRect(8, 24, 240 * bar, 13);
      x.fillStyle = '#05080b'; for (let i = 1; i < 32; i++) x.fillRect(8 + i * 7.5, 24, 1.5, 13);
      text(String(s.gear), 128, 112, 78, f > .97 ? '#ff4030' : '#ffffff', 'center');
      text(String(Math.round(s.kmh)), 72, 88, 34, '#f2f6f8', 'right'); text('km/h', 72, 106, 14, '#7f93a0', 'right');
      text(km, 248, 82, 25, '#ffd257', 'right'); text('TRIP km', 248, 102, 14, '#7f93a0', 'right');
      x.fillStyle = '#26323a'; x.fillRect(8, 119, 240, 1.5);
      text('OIL ' + Math.round(96 + 8 * bar), 10, 137, 15, '#74e08c'); text('H2O ' + Math.round(84 + 5 * bar), 128, 137, 15, '#74e08c', 'center'); text('14.1V', 246, 137, 15, '#74e08c', 'right');
      // co-driver's trip meter: distance, average
      text(km, 122, 184, 41, '#ff9d2e', 'right'); text('AVG', 7, 210, 16, '#a5622a'); text(String(Math.round(s.avg)), 122, 211, 21, '#ff9d2e', 'right');
      // stage computer
      x.fillStyle = '#0c2440'; x.fillRect(128, 146, 128, 18); text('STAGE', 133, 160, 13, '#d5e6f5'); text('SS7', 251, 160, 13, '#ffd257', 'right');
      text(km, 250, 190, 24, '#e8f2f8', 'right'); text(Math.round(s.kmh) + ' km/h', 250, 211, 16, '#6fd0ea', 'right'); text('KM', 134, 189, 13, '#7f93a0');
      t.needsUpdate = true;
    } };
}
