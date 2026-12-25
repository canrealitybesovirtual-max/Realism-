// Cendrevoir: the upper floors in the game. Eighty houses have real rooms upstairs (uppers.mjs designs them, upfloor.mjs
// builds one); drawn and solid all at once they would cost millions of triangles, so each house is built in small time
// slices as you come near (its rooms real behind the glass within about 35 m), drawn only where it can be seen (from in
// front of its windows, never from behind; from inside always), and solid only while you are at its door.
// - every house is one geometry and one draw; what is seen from the street is one run of it (front rooms, then the hall);
// - the house kit's window panes open onto the real room: tex.mjs drops the painted room behind the glass where this
//   window's entry in the uOpen table says the real one is there (a dithered change over far enough not to notice);
// - light: baked daylight and lamplight are kept apart and mixed by the hour; a room's lamp goes on and off with the
//   window glow of nightlights.mjs, and wherever you go upstairs the lamps are on.
import { GLACE } from './homemirror.mjs';
import { fitSeats, solids as solids_ } from './seats.mjs';
import { LEADS } from './tex.mjs';
import { buildUpper, packing, sillsOf, addColliders, LAYERS, KITL, ARTL } from './upfloor.mjs';
import { TILE } from './build.mjs';
import { FLOORS } from './uppers.mjs';

const LOAD = 46, DROP = 72, SOLID = 9, NW = 40, NR = 24;

export function makeUpstairs(THREE, scene, P, T, M, tex, { RAPIER, world, body, solid, small = false, quiet = f => f() }) {
  const list = [...T.uppers.values()], byPlot = T.uppers;
  // ------------------------------------------------ the pictures: the interiors' textures as one stack of 64 px layers
  const PX = 64, ARR = makeLayers(THREE, tex, PX);
  // ------------------------------------------------ which windows are open onto their room (tex.mjs, nightlights.mjs, the panes)
  const OPEN = M.kit.userData.uOpen, od = OPEN.value.image.data;
  // ------------------------------------------------ the rooms' material: one program, uniforms per house
  const G = { uTex: { value: ARR }, uKit: { value: M.kit.map }, uArt: { value: M.i_art.map }, uAmb: { value: new THREE.Color() }, uDay: { value: new THREE.Color() }, uSunD: { value: new THREE.Vector3(0, 1, 0) }, uSunC: { value: new THREE.Color() }, uTime: { value: 0 } };
  const VS = `attribute vec2 aT; attribute vec4 aC, aL; uniform float uLamp[${NR}]; uniform vec3 uO, uR, uN;
    varying vec2 vT; varying vec3 vC, vL, vF; flat varying vec2 vI;
    #include <common>
    #include <fog_pars_vertex>
    uniform vec3 uAmb, uDay;
    void main() { float lr = floor(aL.w * 255.0 + 0.5), em = step(127.5, lr), rm = lr - em * 128.0, on = uLamp[int(rm)];
      vT = aT; vC = aC.rgb * aC.rgb * 2.5; vI = vec2(floor(aC.a * 255.0 + 0.5), rm); float ao = aL.z * aL.z;
      vL = em > 0.5 ? mix(uAmb * 0.8 + uDay * 0.1, vec3(1.0), on) : uAmb * ao + uDay * (aL.x * aL.x) + vec3(1.06, 0.75, 0.43) * on * (aL.y * aL.y * 2.2 + 0.09 * ao);
      vec3 q = position - uO; vF = vec3(dot(q, uR), position.y, -dot(q, uN));
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }`;
  const FS = `precision highp sampler2DArray; uniform sampler2DArray uTex; uniform sampler2D uKit, uArt; uniform vec3 uSunD, uSunC; uniform float uExp; uniform vec4 uWa[${NW}], uWb[${NW}]; uniform vec2 uWr[${NR}];
    varying vec2 vT; varying vec3 vC, vL, vF; flat varying vec2 vI;
    #include <common>
    #include <fog_pars_fragment>
    // the sun through this room's own windows: the ray toward the sun meets a window's plane, and the kit's own frame and glazing bars (its atlas) shade it
    uniform vec3 uO, uR, uN, uDay;${GLACE}
    float sunIn(vec3 p, vec3 n) { float nl = dot(n, uSunD), k = 0.0; if (nl < 0.03) return 0.0; vec2 r = uWr[int(vI.y)];
      for (int i = 0; i < 5; i++) { float j = r.x + float(i); if (j >= r.y) break; vec4 a = uWa[int(j)], b = uWb[int(j)];           // a: plane, u0, u1, wall (0 F, 1 B, 2 L, 3 R); b: y0, y1, cell x, cell y (its size in uWc)
        bool fb = a.w < 1.5; float sd = fb ? uSunD.z : uSunD.x, want = a.w < 0.5 || (a.w > 1.5 && a.w < 2.5) ? -1.0 : 1.0; if (sd * want < 0.02) continue;
        float t = (a.x - (fb ? p.z : p.x)) / sd; if (t < 0.01) continue; vec3 h = p + uSunD * t; float u = ((fb ? h.x : h.z) - a.y) / (a.z - a.y), v = (h.y - b.x) / (b.y - b.x); if (u < 0.0 || u > 1.0 || v < 0.0 || v > 1.0) continue;
        float w = (a.z - a.y), e = 0.02 + t * 0.012, fr = min(min(u, 1.0 - u) * w, min(v, 1.0 - v) * (b.y - b.x)), m = smoothstep(0.03, 0.03 + e, fr) * smoothstep(0.018, 0.018 + e, abs(u - 0.5) * w); m *= smoothstep(0.012, 0.012 + e, (0.5 - abs(fract(v * b.z) - 0.5)) * (b.y - b.x) / b.z); k = max(k, m * (1.0 - 0.35 * smoothstep(0.62, 0.95, abs(u - 0.5) * 2.0))); }
      return k * nl; }
    ${LEADS}
    void main() { vec4 t = vec4(1.0); vec2 lf = fwidth(vT); if (vI.x > ${KITL - 1}.5) { t = texture2D(uKit, vT); if (t.a < 0.5) discard; if (t.a > 0.95 && t.a < 0.995) { if (leadIn(vT, lf) < 0.03 + 0.94 * fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715))))) discard; t.rgb = vec3(0.12); } } else if (vI.x > ${ARTL - 1}.5) { t = texture2D(uArt, vT); vec3 gl = glaceSee(vT, uO + uR * vF.x - uN * vF.z + vec3(0.0, vF.y, 0.0), fract(uO.x * 0.173 + uO.z * 0.311 + vI.y * 0.37), clamp(dot(uDay, vec3(0.6)), 0.03, 1.0), vC); if (isGlace(vT)) t.rgb = gl; } else if (vI.x > 0.5) t = texture(uTex, vec3(vT, vI.x));
      vec3 alb = t.rgb * vC, c = alb * vL; if (uSunC.r > 0.004) { vec3 n = normalize(cross(dFdx(vF), dFdy(vF))); c += alb * uSunC * sunIn(vF, n); }
      gl_FragColor = vec4(c * uExp * mix(vec3(1.0), vec3(1.2, 1.0, 0.7), clamp(uExp * 1.3 - 1.7, 0.0, 1.0)), 1.0);      // (seen from the dark street the lamplight is warmer)
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`;
  const FOGU = () => THREE.UniformsUtils.clone(THREE.UniformsLib.fog);
  const bars = w => w.cell[2] * 256 < 35 && w.cell[3] * 256 > 60 ? 4 : w.cell[2] * 256 > 39 ? 4 : w.cell[3] * 256 > 70 ? 4 : 3;      // glazing bars a window is high (sash, leaded, tall and plain casement)
  function matOf(H, rooms) {
    const a = Array.from({ length: NW }, () => new THREE.Vector4()), b = Array.from({ length: NW }, () => new THREE.Vector4()), r = Array.from({ length: NR }, () => new THREE.Vector2()); let n = 0;
    for (const R of rooms) { const st = n; for (const w of R.wins) { if (n >= NW) break; const g = w.wall === 'F' || w.wall === 'L' ? w.out + w.rd : w.out - w.rd; a[n].set(g, w.u0, w.u1, 'FBLR'.indexOf(w.wall)); b[n].set(w.y0, w.y1, bars(w), 0); n++; } r[R.idx].set(st, n); }
    const u = { ...FOGU(), ...G, uLamp: { value: new Float32Array(NR) }, uExp: { value: 1 }, uO: { value: new THREE.Vector3(H.F.o[0], 0, H.F.o[1]) }, uR: { value: new THREE.Vector3(H.F.r[0], 0, H.F.r[1]) }, uN: { value: new THREE.Vector3(H.F.n[0], 0, H.F.n[1]) }, uWa: { value: a }, uWb: { value: b }, uWr: { value: r }, uSunD: { value: new THREE.Vector3(0, 1, 0) } };
    return new THREE.ShaderMaterial({ uniforms: u, vertexShader: VS, fragmentShader: FS, fog: true, name: 'upstairs' });
  }
  // one material is kept for good: with the last house near you gone its program went too, and the next house compiled it again
  { const k = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(9, 3)), matOf(list[0], [])); k.visible = false; k.name = 'upstairs keeper'; scene.add(k); }
  // the window panes: a sheet of sky on the glass, most at a slant, where the room behind it is real (elsewhere the kit draws its own)
  const wins = list.flatMap(H => H.wins.filter(w => w.live).map(w => ({ w, H }))); {
    const pos = [], nor = [], code = []; for (const { w, H } of wins) { if (w.bal) continue;   // (a French door's leaves carry their own: high.mjs)
      const q = (p, y) => [p[0] - w.n[0] * (w.rd - 0.006), y, p[2] - w.n[1] * (w.rd - 0.006)], a = q(w.a, w.y0), b = q(w.a, w.y1), c = q(w.b, w.y1), d = q(w.b, w.y0), e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], f = (e1[1] * e2[2] - e1[2] * e2[1]) * w.n[0] + (e1[0] * e2[1] - e1[1] * e2[0]) * w.n[1] > 0;
      for (const p of f ? [a, b, c, a, c, d] : [a, c, b, a, d, c]) { pos.push(...p); nor.push(w.n[0], 0, w.n[1]); code.push(w.code); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('aW', new THREE.Float32BufferAttribute(code, 1));
    const wu = M.water.userData.u, m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uOpen: OPEN, uSkyTop: wu.uSkyTop, uSkyHor: wu.uSkyHor },
      vertexShader: `attribute float aW; uniform sampler2D uOpen; varying float vO; varying vec3 vN, vV; void main() { int c = int(aW + 0.5); vO = texelFetch(uOpen, ivec2(c & 63, c >> 6), 0).r; vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = -mv.xyz; vN = normalMatrix * normal; gl_Position = vO < 0.02 ? vec4(2.0, 2.0, 2.0, 1.0) : projectionMatrix * mv; }`,
      fragmentShader: `uniform vec3 uSkyTop, uSkyHor; varying float vO; varying vec3 vN, vV; void main() { float f = pow(1.0 - clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0), 4.0); gl_FragColor = vec4(mix(uSkyHor, uSkyTop, 0.45) * (0.045 + 0.5 * f) * vO, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      }` });
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.renderOrder = 2; mesh.matrixAutoUpdate = false; scene.add(mesh);
  }
  // ------------------------------------------------ one house's state
  for (const H of list) { const F = H.F; H.hallStep = !(H.H & 4) && H.H & 8 ? 'stone' : 'tile'; H.S = { gen: null, cgen: null, mesh: null, cols: null, rc: null, add: 0, solid: false, at: null, vis: false, cs: 0, cd: 0, d: 999, inside: false, here: null }; H.S.sph = [F.o[0] - F.n[0] * H.depth / 2, F.o[1] - F.n[1] * H.depth / 2];
    H.S.top = H.attic ? H.roof.e + H.roof.rise : H.floors[H.floors.length - 1].y + H.floors[H.floors.length - 1].h; H.S.lw = H.wins.filter(w => w.live); H.S.faces = new Set(H.S.lw.map(w => w.wall)); H.S.sideB = new Set(H.S.lw.filter(w => (w.wall === 'L' || w.wall === 'R') && w.u0 > H.h0 - 0.2).map(w => w.wall));
    H.S.info = { id: H.id + '-up', name: H.name, floor: H.L[0].y, rect: [0, 0, 0, 0], upstairs: true }; }
  let work = null, inH = null;
  function* make(H) { const r = yield* buildUpper(H, true); return [r, yield* packing(r.A, H.F.n, H.L[1].y, sillsOf(H))]; }
  function finish(H, [r, { P: p, U, C, L, at, n }]) { const S = H.S, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aT', new THREE.Float16BufferAttribute(U, 2)); g.setAttribute('aC', new THREE.BufferAttribute(C, 4, true)); g.setAttribute('aL', new THREE.BufferAttribute(L, 4, true));
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(S.sph[0], S.top / 2, S.sph[1]), Math.hypot(H.hw, H.depth / 2, S.top / 2)); for (const [k, a] of Object.entries(g.attributes)) if (k !== 'position') a.onUpload(function () { this.array = null; });       // the GPU has it: no second copy kept (only the places: things are put down on them)
    const m = new THREE.Mesh(g, matOf(H, r.rooms)); m.matrixAutoUpdate = false; m.visible = false; scene.add(m); Object.assign(S, { mesh: m, cols: r.cols, seats: r.seats, sat: null, at, n, rooms: r.rooms, tris: r.A.tris, gen: null }); lamps(H, 1, true); }
  function build(H, ms) { const S = H.S, t = performance.now(); S.gen ??= make(H); for (;;) { const r = S.gen.next(); if (r.done) { finish(H, r.value); return true; } if (performance.now() - t > ms) return false; } }
  function drop(H) { const S = H.S; if (S.rc) hard(H, false, true); if (S.mesh) { scene.remove(S.mesh); S.mesh.geometry.dispose(); S.mesh.material.dispose(); } S.mesh = S.gen = S.cgen = S.cols = S.rooms = S.seats = S.sat = null; S.vis = false; for (const w of S.lw) open(w, 0); }
  function open(w, v) { const q = Math.round(v * 255); if (od[w.code] !== q) { od[w.code] = q; OPEN.value.needsUpdate = true; } }
  // solid while you are near: the house's own colliders in, then the plain block over the ground floor out (and back the other way round)
  let spent = 0;      // ms of this frame gone on houses coming within reach: they share it (five at once took 12 ms)
  function hard(H, on, now = false) { const S = H.S, st = solid.get(H.plot) ?? []; if (on) { if (!S.cols) { if (!now && spent > 2) return; S.cgen ??= buildUpper(H, false); const t = performance.now(); for (;;) { const r = S.cgen.next(); if (r.done) { S.cols = r.value.cols; S.seats = r.value.seats; S.sat = null; S.cgen = null; break; } if (!now && performance.now() - t > 2.5) { spent += 2.5; return; } } } S.rc ??= []; const to = now ? S.cols.length : Math.min(S.cols.length, S.add + 40); if (S.add < to) { quiet(() => S.rc.push(...addColliders(RAPIER, world, body, S.cols.slice(S.add, to)))); S.add = to; } if (S.add >= S.cols.length && !S.solid) { S.solid = true; for (const c of st) c.setEnabled(false); } }
    else { if (S.solid) { S.solid = false; for (const c of st) c.setEnabled(true); } const n = now ? S.rc.length : Math.min(40, S.rc.length); quiet(() => { for (let i = 0; i < n; i++) world.removeCollider(S.rc.pop(), false); }); S.add = S.rc.length; if (!S.rc.length) S.rc = null; } }
  // ------------------------------------------------ the lamps: on with the windows' own evening (nightlights.mjs), and where you are
  const sm = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); }; let night = 0, min = 720;
  function sched(q) { if (!q) return 0; const [thr, off, hue, lit, r] = q; if (!lit) return 0; const wake = 345 + r * 130, t = min >= 720 ? 1 - sm(off, off + 4, min) : Math.max(1 - sm(off, off + 4, min + 1440), sm(wake, wake + 4, min)); return sm(thr * 0.85, thr * 0.85 + 0.08, night) * t * (0.7 + 0.3 * r); }
  function lamps(H, k) { const S = H.S, a = S.mesh.material.uniforms.uLamp.value; for (const R of S.rooms) { let t = R.sched === undefined ? 0 : sched(R.sched); if (S.inside) { const same = R.idx === 0 || Math.abs(R.y - S.fy) < 1.2; if (same) t = Math.max(t, R.idx === 0 || !R.wins.length ? 0.85 : 0.25 + 0.65 * night); } a[R.idx] += (t - a[R.idx]) * k; } }
  // ------------------------------------------------ where the player is
  const toF = (H, x, z) => { const F = H.F; H.S.cs = (x - F.o[0]) * F.r[0] + (z - F.o[1]) * F.r[1]; H.S.cd = -((x - F.o[0]) * F.n[0] + (z - F.o[1]) * F.n[1]); };
  function houseAt(x, y, z) { for (const H of list) { if (H.S.d > 30 && H.S.d < 900) continue; toF(H, x, z); const s = H.S.cs, d = H.S.cd; if (Math.abs(s) < H.hw && d > -0.5 && d < H.depth && y > H.L[0].y - 0.4 && y < H.S.top && (y > H.L[1].y - 1.35 || d > H.I.back + 0.06)) return H; } return null; }
  function roomName(H, x, y, z) { toF(H, x, z); const s = H.S.cs, d = H.S.cd; let f = 0; for (const FL of H.floors) if (y > FL.y - 0.5) f = FL.f; const FL = H.floors[f - 1], R = FL?.rooms.find(R => s > R.s0 - 0.1 && s < R.s1 + 0.1 && d > R.d0 - 0.1 && d < R.d1 + 0.1); return [f, R, FL]; }
  let lastKey = '';
  function inside(x, z, y) { const H = inH && near(inH, x, y, z) ? inH : houseAt(x, y, z); if (!H) return null; toF(H, x, z); if (H.S.cd < -0.02 || H.terr && H.S.cd > H.terr.dc && y > H.roof.e - 0.4) return null; const I = H.S.info, [f, R, FL] = roomName(H, x, y, z), own = FL?.flat && (R || H.side * H.S.cs < FL.flat.px), key = H.id + f + (R?.id ?? (own ? 'h' : '')); if (key !== lastKey) { lastKey = key; I.name = own ? `${FL.flat.name}, ${R ? R.title : 'the hall'}` : H.several ? (!f ? 'The stair' : R ? (FL.attic ? 'Under the roof, ' + R.title : R.title) : FL.attic ? 'The attic landing' : `The landing, ${FLOORS[f]}`) : H.name + (f ? (FL.attic ? ', ' + (R ? R.title : 'under the roof') : `, ${FLOORS[f]}, ${R ? R.title : 'the landing'}`) : ', the stair'); I.floor = f ? FL.y : H.L[0].y; I.step = !f ? H.hallStep : R?.floor === 'i_boards' || !R ? 'wood' : 'tile'; } return I; }
  const near = (H, x, y, z) => { toF(H, x, z); const s = H.S.cs, d = H.S.cd; return Math.abs(s) < H.hw && d > -0.5 && d < H.depth && y > H.L[0].y - 0.4 && y < H.S.top && (y > H.L[1].y - 1.35 || d > H.I.back + 0.06); };

  // for the things put down upstairs (useitems.mjs): which house and floor a point is on, near or far, and the house you are in as drawn
  function roomAt(x, y, z) { for (const H of list) { const F = H.F; if (Math.abs(x - F.o[0]) + Math.abs(z - F.o[1]) > 40) continue; if (y < H.L[1].y - 0.4 || !near(H, x, y, z)) continue; let f = 0; for (const FL of H.floors) if (y > FL.y - 0.5) f = FL.f; H.S.at0 ??= {}; return H.S.at0[f] ??= { id: H.id, up: H, floor: f ? H.floors[f - 1].y : H.L[0].y, chunk: `up:${H.plot}:${f}`, rect: [0, 0, 0, 0] }; } return null; }
  const solids = () => inH?.S.mesh ? [inH.S.mesh] : [];
  // a jump to a place upstairs (a saved game): the house built and solid before you stand in it
  function ensure(x, z, y) { for (const H of list) { toF(H, x, z); if (Math.abs(H.S.cs) < H.hw + 2 && H.S.cd > -4 && H.S.cd < H.depth + 1) { if (!H.S.mesh) build(H, 1e9); hard(H, true, true); } } }
  let tick = 0;
  function update(dt, cam, pos, o) {
    night = o.night; min = o.min; const day = 1 - night, dim = 1 - 0.35 * (o.rain ?? 0); G.uAmb.value.setRGB(0.2 * day * dim + 0.012, 0.184 * day * dim + 0.014, 0.16 * day * dim + 0.02); G.uDay.value.setRGB(1.3 * day * dim + 0.02 * night, 1.38 * day * dim + 0.024 * night, 1.45 * day * dim + 0.034 * night);
    const k = Math.min(1, dt * 4); tick++; const px = pos.x, py = pos.y, pz = pos.z; let want = null, wd = 1e9; inH = null; spent = 0;
    for (const H of list) { const S = H.S; S.d = Math.hypot(cam.x - S.sph[0], cam.z - S.sph[1]); if (S.d > DROP + 12) { if (S.mesh || S.gen) drop(H); S.vis = false; continue; }
      if (near(H, px, py, pz) || (S.solid && Math.abs(S.cs) < H.hw && S.cd > 0 && S.cd < H.depth && (py > H.L[0].y - 0.5 || H.cellar?.open))) { S.inside = true; S.fy = py; inH = H; } else S.inside = false;
      const ps = S.cs, pd = S.cd, dp = Math.hypot(Math.max(0, Math.abs(ps) - H.hw), Math.max(0, -pd, pd - H.depth));                                          // the player's distance from the walls (frame set by near())
      if (dp < SOLID && py > -1) hard(H, true, S.inside || dp < 2); else if (S.rc && dp > SOLID + 5) hard(H, false);
      toF(H, cam.x, cam.z); const s = S.cs, d = S.cd, ds = Math.max(0, Math.abs(s) - H.hw), dd = Math.max(0, -d, d - H.depth), D = Math.hypot(ds, dd), fF = d < -0.05, fB = d > H.depth + 0.05, fL = s < -H.hw, fR = s > H.hw, see = (fF && S.faces.has('F')) || (fB && S.faces.has('B')) || (fL && S.faces.has('L')) || (fR && S.faces.has('R')), inn = !ds && !dd;
      if (D > DROP) { if (S.mesh || S.gen) drop(H); continue; }
      if (!S.mesh && D < (small ? LOAD - 10 : LOAD) && (see || D < 14)) { const q = D - (inn ? 100 : 0) - (S.gen ? 6 : 0) + (fF ? 0 : 6); if (q < wd) { wd = q; want = H; } }
      if (!S.mesh) continue;
      const vis = inn || (see && D < 42); if (vis !== S.vis) { S.vis = vis; S.mesh.visible = vis; if (!vis) for (const w of S.lw) open(w, 0); }
      if (!vis) continue;
      // the run of the geometry that can be seen from here (from the ground-floor room: the hall through its doorway)
      const a = S.at, all = inn || (fL && S.sideB.has('L')) || (fR && S.sideB.has('R')), far = D > (small ? 14 : 20); let i0 = 0, i1 = a.end; const below = cam.y < H.L[1].y; if (inn && below && cam.y < H.L[1].y - 0.4 && d < H.h0) { i0 = a.Ho; i1 = a.Bb; } else if (!all) { if (fF) { i0 = below ? (far ? a.Fb : a.Fs) : a.Fu; i1 = below ? a.Hl : a.Hi; } else if (fB) { i0 = a.Hc; i1 = below ? (far ? a.Bs : a.Bu) : a.Bi; } } S.mesh.geometry.setDrawRange(i0, i1 - i0);
      for (const w of S.lw) { const f = w.wall === 'F' ? fF : w.wall === 'B' ? fB : w.wall === 'L' ? fL : fR; open(w, inn ? 1 : f ? 1 - sm(31, 40, D) : 0); }
      if (S.inside || (tick + H.H) % 4 === 0) lamps(H, S.inside ? k : Math.min(1, k * 4));
      const U = S.mesh.material.uniforms, F = H.F, sd = o.sunDir, ex = inn ? 1.28 - 0.28 * night : 0.6 + 1.5 * night; U.uExp.value += (ex - U.uExp.value) * k;      // the eye outside: rooms are dark behind the glass by day, bright by night
      U.uSunD.value.set(sd.x * F.r[0] + sd.z * F.r[1], sd.y, -(sd.x * F.n[0] + sd.z * F.n[1])); }
    G.uSunC.value.copy(o.sunCol).multiplyScalar(o.sunK);
    if (want) build(want, (wd < 12 ? 7 : 3.5) * (small || o.xr ? 0.7 : 1) * (spent ? 0.6 : 1));
  }
  const stats = () => ({ built: list.filter(H => H.S.mesh).length, drawn: list.filter(H => H.S.vis).length, solid: list.filter(H => H.S.solid).length, tris: list.reduce((a, H) => a + (H.S.vis ? H.S.mesh.geometry.drawRange.count / 3 : 0), 0) });
  return { matOf, roomAt, solids, update, ensure, inside, list, stats, G, build, byPlot, get here() { return inH; }, get seats() { const S = inH?.S; return S?.seats ? S.sat ??= fitSeats(S.seats, solids_(S.cols), inH.id) : null; } };
}

// the interiors' textures (tex.mjs canvases) and four wallpapers and a chimney brick of our own, as layers of one array texture
function makeLayers(THREE, tex, PX) {
  const SRC = { i_wall: 'iplaster', i_wood: 'wood', i_oak: 'iwood', i_panel: 'panel', i_boards: 'boards', i_terra: 'terra', i_tile: 'tile', i_damier: 'damier', i_flags: 'flags', i_zinc: 'zinc', i_menu: 'menu', i_floor: 'ctile', i_mosaic: 'mosaic' };
  const N = LAYERS.length, data = new Uint8Array(PX * PX * 4 * N), cv = document.createElement('canvas'); cv.width = cv.height = PX; const c = cv.getContext('2d', { willReadFrequently: true }); c.imageSmoothingEnabled = false;
  let sd = 97; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const soft = f => '#' + [1, 3, 5].map(i => Math.round(parseInt(f.slice(i, i + 2), 16) * 0.5 + 0.5 * 238).toString(16).padStart(2, '0')).join('');      // old printed paper: the inks have faded into it
  const px = (x, y, w, h, f) => { c.fillStyle = soft(f); for (const dx of [0, PX, -PX]) for (const dy of [0, PX, -PX]) c.fillRect(Math.round(x) + dx, Math.round(y) + dy, w, h); }, grain = a => { const im = c.getImageData(0, 0, PX, PX); for (let i = 0; i < im.data.length; i += 4) { const k = 1 + (r() - 0.5) * a; for (let j = 0; j < 3; j++) im.data[i + j] = Math.min(255, im.data[i + j] * k); } c.putImageData(im, 0, 0); };
  // wallpapers: printed in a slightly darker and a second ink on the paper's own colour (the room's colour multiplies them); a metre a repeat
  const DRAW = {
    u_sprig: () => { c.fillStyle = '#f4f2ec'; c.fillRect(0, 0, PX, PX); for (let j = 0; j < 8; j++) for (let i = 0; i < 4; i++) { const x = i * 16 + (j % 2) * 8 + 3, y = j * 8 + 1; px(x, y + 2, 1, 4, '#b9bfa2'); px(x - 1, y + 3, 1, 1, '#a9b394'); px(x + 1, y + 4, 1, 1, '#a9b394'); px(x - 1, y, 3, 2, '#d59a8c'); px(x, y - 1, 1, 1, '#c47e74'); px(x + 0, y + 0, 1, 1, '#f0d8a8'); } grain(0.05); },
    u_stripe: () => { c.fillStyle = '#f5f3ee'; c.fillRect(0, 0, PX, PX); for (let i = 0; i < 16; i++) { c.fillStyle = i % 2 ? '#dcd6c8' : '#f5f3ee'; c.fillRect(i * 4, 0, 4, PX); if (i % 2) { c.fillStyle = '#c4b8a4'; c.fillRect(i * 4, 0, 1, PX); } } for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) px(i * 8 + 1, j * 8 + (i % 2) * 4, 2, 1, '#cfa89a'); grain(0.04); },
    u_trellis: () => { c.fillStyle = '#f3f1ea'; c.fillRect(0, 0, PX, PX); for (let y = 0; y < PX; y++) for (const q of [1, -1]) { const x = ((q * y) % 16 + 16) % 16; for (let k = 0; k < 4; k++) px(x + k * 16, y, 1, 1, '#c3cab2'); } for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) { px(i * 16 - 1, j * 16 - 1, 3, 3, '#a8b48c'); px(i * 16 + 7, j * 16 + 7, 3, 3, '#cf9a8e'); px(i * 16 + 8, j * 16 + 8, 1, 1, '#f2dca8'); } grain(0.04); },
    u_star: () => { c.fillStyle = '#f6f5f0'; c.fillRect(0, 0, PX, PX); for (let j = 0; j < 6; j++) for (let i = 0; i < 4; i++) { const x = i * 16 + (j % 2) * 8 + 4, y = Math.round(j * 10.67) + 2, f = ['#d8b45a', '#8aa8b8', '#cf8f7c'][(i + j) % 3]; px(x, y - 1, 1, 3, f); px(x - 1, y, 3, 1, f); } grain(0.03); },
    u_brick: () => { c.fillStyle = '#8a7f72'; c.fillRect(0, 0, PX, PX); for (let j = 0; j < 27; j++) { const y = Math.round(j * PX / 27); for (let i = 0; i < 9; i++) { const g = 0.8 + r() * 0.35; c.fillStyle = `rgb(${150 * g | 0},${88 * g | 0},${66 * g | 0})`; c.fillRect(Math.round(i * 7.11 + (j % 2) * 3.5), y, 6, 2); if (j % 2 && i === 8) c.fillRect(0, y, 3, 2); } } grain(0.14); },
  };
  // point de Hongrie: strips of short oak battens meeting at 45 degrees (two metres a repeat, 50 cm a strip)
  DRAW.u_chevron = () => { const T = Array.from({ length: 256 }, () => 0.87 + r() * 0.24); for (let x = 0; x < PX; x++) for (let y = 0; y < PX; y++) { const s = x >> 4, u = x & 15, v = (((s & 1 ? y + u : y - u) % PX) + PX) % PX, b = v >> 2, g = T[(b * 4 + s * 7) & 255] * (0.965 + r() * 0.06), j = (v & 3) === 3, e = u === 0; c.fillStyle = e ? '#6c5742' : j ? `rgb(${142 * g | 0},${116 * g | 0},${88 * g | 0})` : `rgb(${180 * g | 0},${148 * g | 0},${113 * g | 0})`; c.fillRect(x, y, 1, 1); } };
  // lambris: painted matchboard, eight upright boards a metre with a bead and a groove between them (the room's paint colours it)
  DRAW.u_lambris = () => { for (let i = 0; i < 8; i++) { const g = 226 + r() * 14, col = v => `rgb(${v | 0},${v | 0},${v * 0.985 | 0})`; c.fillStyle = col(g); c.fillRect(i * 8, 0, 8, PX); c.fillStyle = col(g * 0.74); c.fillRect(i * 8, 0, 1, PX); c.fillStyle = col(g * 1.05); c.fillRect(i * 8 + 1, 0, 1, PX); for (let k = 0; k < 5; k++) { c.fillStyle = col(g * (0.95 + r() * 0.03)); c.fillRect(i * 8 + 2 + r() * 5 | 0, r() * PX | 0, 1, 6 + r() * 14 | 0); } } };
  // faience, 12.5 cm: each tile glazed a little differently, a lit upper edge, a hair of grout (finer than the shops' 32 px)
  DRAW.i_tile = () => { for (let j = 0; j < 8; j++) for (let i = 0; i < 8; i++) { const g = 232 + r() * 16, w = (r() - 0.5) * 8, q = k => `rgb(${(g + w) * k | 0},${g * k | 0},${(g - w) * k * 0.985 | 0})`, x = i * 8, y = j * 8; c.fillStyle = q(0.87); c.fillRect(x, y, 8, 8); c.fillStyle = q(1); c.fillRect(x + 1, y + 1, 7, 7); c.fillStyle = q(1.04); c.fillRect(x + 1, y + 1, 7, 1); c.fillStyle = q(0.97); c.fillRect(x + 2 + (r() * 3 | 0), y + 3, 3, 3); } };
  // rubble: rough stones in uneven courses, wide lime joints; trodden earth: lumps, straw and coal grit
  DRAW.u_rubble = () => { c.fillStyle = '#b4aa98'; c.fillRect(0, 0, PX, PX); let y = 0; for (const h of [9, 7, 10, 8, 6, 9, 8, 7]) { let x = -Math.floor(r() * 8); const x0 = x; while (x < x0 + PX) { const w = Math.min(5 + Math.floor(r() * 12), x0 + PX - x), g = 0.8 + r() * 0.3, k = r(); for (const dx of [0, PX, -PX]) { for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) { const e = (i === 0 || i === w - 2) && (j === 0 || j === h - 2); if (e) continue; const s = g * (j === 0 ? 1.13 : j === h - 2 ? 0.8 : 1) * (0.94 + 0.12 * Math.abs(Math.sin(i * 12.9 + j * 7.3 + x))); c.fillStyle = k < 0.2 ? `rgb(${182 * s | 0},${154 * s | 0},${136 * s | 0})` : k < 0.7 ? `rgb(${184 * s | 0},${172 * s | 0},${152 * s | 0})` : `rgb(${164 * s | 0},${160 * s | 0},${150 * s | 0})`; c.fillRect(x + i + dx, y + j, 1, 1); } } x += w; } y += h; } };
  DRAW.u_oldbrick = () => { c.fillStyle = '#a89c8c'; c.fillRect(0, 0, PX, PX); for (let j = 0; j < 16; j++) for (let i = 0; i < 5; i++) { const g = 0.86 + r() * 0.24, k = r(), x = Math.round(i * 12.8 + (j % 2) * 6.4), q = k < 0.62 ? [176, 128, 106] : k < 0.86 ? [186, 146, 122] : [142, 108, 96]; for (const dx of [0, -PX]) for (let v = 0; v < 3; v++) { const s = g * [1.06, 1, 0.88][v]; c.fillStyle = `rgb(${q[0] * s | 0},${q[1] * s | 0},${q[2] * s | 0})`; c.fillRect(x + dx, j * 4 + v, 12, 1); } } };      // cellar brick: one and a quarter metres a repeat, lime over it
  DRAW.u_earth = () => { c.fillStyle = '#7c6e5c'; c.fillRect(0, 0, PX, PX); const dot = (x, y, w, h, f) => { c.fillStyle = f; for (const dx of [0, PX, -PX]) for (const dy of [0, PX, -PX]) c.fillRect(x + dx, y + dy, w, h); }; for (let i = 0; i < 900; i++) { const g = 0.88 + r() * 0.24; dot(Math.floor(r() * PX), Math.floor(r() * PX), 1 + Math.floor(r() * 2), 1 + Math.floor(r() * 2), `rgb(${126 * g | 0},${112 * g | 0},${94 * g | 0})`); } for (let i = 0; i < 26; i++) { const g = 0.8 + r() * 0.4; dot(Math.floor(r() * PX), Math.floor(r() * PX), 2, 1 + Math.floor(r() * 2), `rgb(${150 * g | 0},${142 * g | 0},${128 * g | 0})`); } for (let i = 0; i < 4; i++) dot(Math.floor(r() * PX), Math.floor(r() * PX), 3 + Math.floor(r() * 3), 1, '#a8905c'); };
  LAYERS.forEach((k, l) => { c.clearRect(0, 0, PX, PX); if (DRAW[k]) DRAW[k](); else if (SRC[k] && tex[SRC[k]]?.image) c.drawImage(tex[SRC[k]].image, 0, 0, PX, PX); else { c.fillStyle = '#fff'; c.fillRect(0, 0, PX, PX); } const im = c.getImageData(0, 0, PX, PX).data, o = l * PX * PX * 4; for (let y = 0; y < PX; y++) data.set(im.subarray((PX - 1 - y) * PX * 4, (PX - y) * PX * 4), o + y * PX * 4); });   // row 0 at the bottom, as three's canvases
  const t = new THREE.DataArrayTexture(data, PX, PX, N); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}
