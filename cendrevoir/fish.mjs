// Cendrevoir: what lives in the canal. Roach in shoals and a few big carp just under the surface: dark shapes you see
// looking down from a bridge or the wharf edge (less at a slant, where the water mirrors the town), tails beating as
// they swim, a silver flash when a roach turns on its side, the shoal wheeling together; they keep off the hulls and
// the lock, and dart away from a shadow on the wharf edge or the rowboat. Drawn as shapes in the water's surface
// (one instanced draw: depth tints and blurs them), so they cost nothing on the Quest. And green frogs on the lily
// pads at the quiet west end: crouched, throat pulsing; come close and they leap into the water with a plop and a
// ring, climbing back onto a pad a while later.
import { WATER } from './watersim.mjs';
export function makeFish(THREE, scene, P, boats = [], reeds = null, sfx = {}) {
  const C = P.CANAL, Y = C.yWater, W = C.water, rnd = (() => { let s = 9; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
  const X0 = C.gates[0][1] + 2, X1 = (C.lock?.x0 ?? 96) - 6;
  // ---------------------------------------------------------------- the fish: shoals and loners
  const kinds = [{ n: 14, len: [0.16, 0.24], sp: 0.55, col: [0.16, 0.18, 0.15], glint: 1, x: -60 }, { n: 12, len: [0.15, 0.22], sp: 0.5, col: [0.16, 0.18, 0.15], glint: 1, x: 30 },
    { n: 6, len: [0.22, 0.3], sp: 0.45, col: [0.17, 0.19, 0.12], glint: 0.4, x: -20 },                        // perch
    { n: 1, len: [0.55, 0.7], sp: 0.22, col: [0.2, 0.17, 0.11], glint: 0, x: -35, solo: true }, { n: 1, len: [0.5, 0.62], sp: 0.2, col: [0.2, 0.17, 0.11], glint: 0, x: 55, solo: true }];   // carp
  const F = [], groups = [];
  kinds.forEach((k, gi) => {
    const g = { x: k.x, z: (rnd() - 0.5) * 4, hd: rnd() * 6.28, sp: k.sp, wander: rnd() * 100, flee: 0, fx: 0, fz: 0 }; groups.push(g);
    for (let i = 0; i < k.n; i++) F.push({ g: gi, k, len: k.len[0] + rnd() * (k.len[1] - k.len[0]), ox: (rnd() - 0.5) * 1.6, oz: (rnd() - 0.5) * 1.0, x: g.x, z: g.z, hd: g.hd, ph: rnd() * 6.28, d: 0.08 + rnd() * 0.3, flash: 0 });
  });
  const geo = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
  const aD = new Float32Array(F.length * 4), aC = new Float32Array(F.length * 4);    // depth, phase, glint, speed | colour, length
  const im = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    uniforms: { uT: { value: 0 }, uSky: { value: new THREE.Color(0.6, 0.65, 0.7) }, uLight: { value: 1 } },
    vertexShader: `attribute vec4 aD, aC; varying vec2 vUv; varying vec4 vD, vC; varying float vV;
      void main() { vUv = uv; vD = aD; vC = aC; vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
        vec3 V = normalize(cameraPosition - wp.xyz); vV = clamp(V.y, 0.0, 1.0); gl_Position = projectionMatrix * viewMatrix * wp; }`,
    fragmentShader: `uniform float uT, uLight; uniform vec3 uSky; varying vec2 vUv; varying vec4 vD, vC; varying float vV;
      void main() {
        // the fish along +x of its quad: nose at 1, tail fork at 0; the tail beats with its swimming
        vec2 p = vUv; float x = p.x, beat = sin(uT * (6.0 + vD.w * 10.0) + vD.y) * (0.05 + vD.w * 0.08) * (1.0 - x) * (1.0 - x);
        float y = (p.y - 0.5) - beat;
        float tb = clamp((x - 0.22) / 0.78, 0.0, 1.0);
        float body = tb > 0.45 ? 0.135 * pow(max(0.0, 1.0 - pow((tb - 0.45) / 0.55, 2.0)), 0.35) : mix(0.058, 0.135, smoothstep(0.0, 0.45, tb));   // round head, widest a third back, a slim wrist
        body *= step(0.2, x);
        float lobe = x < 0.24 ? mix(0.055, 0.2, smoothstep(0.22, 0.0, x)) : 0.0, notch = x < 0.24 ? 0.16 * smoothstep(0.17, 0.0, x) : 0.0;   // the forked tail
        float soft = 0.01 + vD.x * 0.04, ay = abs(y);
        float aBody = smoothstep(body + soft, body - soft, ay) * step(0.2, x);
        float aTail = x < 0.24 && x > 0.0 ? smoothstep(lobe + soft, lobe - soft, ay) * smoothstep(notch - soft, notch + soft, ay + 0.01 * (1.0 - step(0.06, x))) : 0.0;
        float fin = (x > 0.6 && x < 0.74) ? smoothstep(0.05, 0.0, abs(ay - body - 0.03 * sin((x - 0.6) / 0.14 * 3.14159))) * 0.55 : 0.0;   // pectoral fins, pale
        float a = max(max(aBody, aTail * 0.85), fin);
        if (a < 0.02) discard;
        float depth = vD.x, vis = (0.35 + 0.65 * vV) * exp(-depth * 2.6) * (0.65 + 0.35 * uLight);
        float flank = body > 0.0 ? smoothstep(0.35, 1.0, ay / max(body, 0.001)) : 0.0;
        vec3 c = mix(vC.rgb * 1.25, vec3(0.42, 0.47, 0.42), flank * 0.7);          // dark back, silvery-olive flanks
        c = mix(c, vec3(0.55, 0.56, 0.5), max(fin * 1.6, aTail * 0.25));
        c *= 1.0 - 0.45 * smoothstep(0.03, 0.0, ay) * aBody;                          // the dark line of the back
        c *= 1.0 - 0.8 * smoothstep(0.022, 0.012, length(vec2(x - 0.9, ay - 0.075)));   // eyes
        c = mix(c, vec3(0.1, 0.14, 0.13), clamp(depth * 1.6, 0.0, 0.7));
        c += vec3(0.8, 0.82, 0.84) * vD.z * (1.0 - flank * 0.3) * aBody * uLight;  // a roach turning: a silver flash
        gl_FragColor = vec4(c, a * 0.9 * vis);
      }`,
  }), F.length);
  geo.setAttribute('aD', new THREE.InstancedBufferAttribute(aD, 4)); geo.setAttribute('aC', new THREE.InstancedBufferAttribute(aC, 4));
  im.frustumCulled = false; im.renderOrder = 3; scene.add(im);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), sc = new THREE.Vector3();
  const blocked = (x, z) => Math.abs(z) > W - 0.5 || x < X0 || x > X1 || boats.some(b => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw), u = dx * c - dz * s, w = dx * s + dz * c; return Math.abs(u) < b.len / 2 + 0.6 && Math.abs(w) < b.beam / 2 + 0.5; });
  // ---------------------------------------------------------------- frogs on the lily pads
  const pads = reeds?.padList ?? [], Yp = (reeds?.Y ?? Y) + 0.012, frogs = [];
  const pick = []; for (let i = 0; i < pads.length && pick.length < 7; i += Math.max(1, Math.floor(pads.length / 7))) if (pads[i].s > 0.22) pick.push(i);
  const fbody = new THREE.Group();
  const skin = new THREE.MeshLambertMaterial({ color: 0x5a7a34 }), belly = new THREE.MeshLambertMaterial({ color: 0xc8c08a }), eye = new THREE.MeshLambertMaterial({ color: 0x1a1612 }), dark = new THREE.MeshLambertMaterial({ color: 0x3a4a22 });
  const mkFrog = () => {
    const g = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.04, 8, 6), skin); b.scale.set(1, 0.62, 1.35); b.position.set(0, 0.024, 0); b.rotation.x = -0.25; g.add(b);
    const hd = new THREE.Mesh(new THREE.SphereGeometry(0.028, 8, 6), skin); hd.scale.set(1.15, 0.7, 1); hd.position.set(0, 0.03, -0.045); g.add(hd);
    const th = new THREE.Mesh(new THREE.SphereGeometry(0.018, 6, 4), belly); th.position.set(0, 0.018, -0.05); g.add(th); g.userData.throat = th;
    for (const s of [-1, 1]) {
      const e = new THREE.Mesh(new THREE.SphereGeometry(0.009, 6, 4), eye); e.position.set(s * 0.017, 0.046, -0.052); g.add(e);
      const lid = new THREE.Mesh(new THREE.SphereGeometry(0.011, 6, 4), skin); lid.scale.y = 0.6; lid.position.set(s * 0.017, 0.05, -0.05); g.add(lid);
      const thigh = new THREE.Mesh(new THREE.SphereGeometry(0.02, 6, 4), dark); thigh.scale.set(0.7, 0.55, 1.5); thigh.position.set(s * 0.04, 0.012, 0.03); thigh.rotation.y = s * 0.5; g.add(thigh);
      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.004, 0.035), dark); foot.position.set(s * 0.05, 0.003, -0.005); foot.rotation.y = s * 0.3; g.add(foot);
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.02, 0.008), skin); arm.position.set(s * 0.024, 0.01, -0.05); g.add(arm);
    }
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(0.008, 0.003, 0.06), new THREE.MeshLambertMaterial({ color: 0x8ab04a })); stripe.position.set(0, 0.049, 0.0); stripe.rotation.x = -0.25; g.add(stripe);
    g.traverse(o => { if (o.isMesh) o.castShadow = false; });
    return g;
  };
  pick.forEach((pi, i) => { const pd = pads[pi], g = mkFrog(), s = 0.9 + rnd() * 0.35; g.scale.setScalar(s); g.position.set(pd.x, Yp, pd.z); g.rotation.y = rnd() * 6.28; scene.add(g);
    frogs.push({ g, pad: pi, home: pi, st: 'sit', t: 0, back: 0, from: new THREE.Vector3(), to: new THREE.Vector3(), ph: rnd() * 6.28 }); });
  void fbody;
  const ring = [];                                                                // splash rings when they leap in
  const rgeo = new THREE.RingGeometry(0.92, 1, 24).rotateX(-Math.PI / 2), rmat = new THREE.MeshBasicMaterial({ color: 0xdfe6ea, transparent: true, opacity: 0, depthWrite: false });
  for (let k = 0; k < 6; k++) { const m = new THREE.Mesh(rgeo, rmat.clone()); m.visible = false; scene.add(m); ring.push({ m, t: 9 }); }
  const splash = (x, z) => { const r = ring.find(r => r.t > 1.6) ?? ring[0]; r.t = 0; r.m.position.set(x, Y + 0.004, z); r.m.visible = true; sfx.plop?.(x, z); };
  // ---------------------------------------------------------------- update
  let t = 0;
  let awake = true;
  function update(dt, pos, light = 1) {
    t += dt; im.material.uniforms.uT.value = t; im.material.uniforms.uLight.value = light;
    const onEdge = pos && pos.y > C.yWharf - 0.5 && pos.y < C.yWharf + 1.5 ? pos : null;          // someone on the wharf (or the street above: no)
    groups.forEach((g, gi) => {
      const k = kinds[gi];
      g.wander += dt * 0.3; g.hd += Math.sin(g.wander * 1.7 + gi) * dt * 0.35;
      let sp = g.sp;
      if (onEdge && Math.hypot(onEdge.x - g.x, onEdge.z - g.z) < 3.2 && Math.abs(onEdge.z) > W - 2) { g.flee = 1.2; g.hd = Math.atan2(g.z - onEdge.z, g.x - onEdge.x); }
      if (g.flee > 0) { g.flee -= dt; sp = g.sp * 4; }
      const nx = g.x + Math.cos(g.hd) * sp * dt, nz = g.z + Math.sin(g.hd) * sp * dt;
      if (blocked(nx, nz)) g.hd += 2.2 + rnd(); else { g.x = nx; g.z = nz; }
      void k;
    });
    F.forEach((f, i) => {
      const g = groups[f.g], k = f.k, tx = g.x + (k.solo ? 0 : f.ox * Math.cos(g.hd) - f.oz * Math.sin(g.hd)), tz = g.z + (k.solo ? 0 : f.ox * Math.sin(g.hd) + f.oz * Math.cos(g.hd));
      const dx = tx - f.x, dz = tz - f.z, dist = Math.hypot(dx, dz), want = dist > 0.05 ? Math.atan2(dz, dx) : g.hd;
      let dh = ((want - f.hd + Math.PI) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) - Math.PI; f.hd += Math.max(-3, Math.min(3, dh * 3)) * dt;
      const spd = Math.min(1.6, dist * 1.5 + g.sp * (g.flee > 0 ? 3 : 0.9));
      f.x += Math.cos(f.hd) * spd * dt; f.z += Math.sin(f.hd) * spd * dt; f.ph += dt;
      if (k.glint && Math.abs(dh) > 0.9 && Math.random() < dt * 2) f.flash = 1; f.flash = Math.max(0, f.flash - dt * 3);
      const dd = f.d + Math.sin(t * 0.3 + i) * 0.05;
      q.setFromAxisAngle(up, -f.hd); m4.compose(v.set(f.x, Y + 0.003, f.z), q, sc.set(f.len, 1, f.len * 0.9));
      im.setMatrixAt(i, m4);
      aD[i * 4] = Math.max(0, dd); aD[i * 4 + 1] = f.ph; aD[i * 4 + 2] = f.flash * k.glint; aD[i * 4 + 3] = Math.min(1, spd / 1.2);
      aC[i * 4] = k.col[0]; aC[i * 4 + 1] = k.col[1]; aC[i * 4 + 2] = k.col[2]; aC[i * 4 + 3] = f.len;
    });
    im.instanceMatrix.needsUpdate = true; geo.attributes.aD.needsUpdate = true; geo.attributes.aC.needsUpdate = true;
    // frogs
    if (awake) for (const fr of frogs) {
      const pd = pads[fr.pad], d = pos ? Math.hypot(pos.x - pd.x, pos.z - pd.z) : 99;
      if (fr.st === 'sit') {
        fr.g.position.y = Yp + 0.6 * WATER.h(pd.x, pd.z);
        fr.g.userData.throat && fr.g.children[2].scale.setScalar(1 + 0.25 * Math.max(0, Math.sin((t + fr.ph) * 5)));   // the throat pulsing
        if (d < 2.4) { fr.st = 'leap'; fr.t = 0; fr.from.copy(fr.g.position); const a = Math.atan2(pd.z - pos.z, pd.x - pos.x); fr.to.set(pd.x + Math.cos(a) * 0.7, Y - 0.05, pd.z + Math.sin(a) * 0.7); fr.g.rotation.y = -a - Math.PI / 2; }
      } else if (fr.st === 'leap') {
        fr.t += dt * 2.4; const u = Math.min(1, fr.t);
        fr.g.position.lerpVectors(fr.from, fr.to, u); fr.g.position.y += Math.sin(u * Math.PI) * 0.22;
        if (u >= 1) { fr.st = 'gone'; fr.g.visible = false; fr.back = 25 + rnd() * 40; splash(fr.to.x, fr.to.z); WATER.drop(fr.to.x, fr.to.z, 0.22, 0.05); }
      } else if (fr.st === 'gone') {
        fr.back -= dt;
        if (fr.back < 0 && d > 6) { let best = fr.home; const near = pads.map((p, j) => [j, Math.hypot(p.x - pads[fr.home].x, p.z - pads[fr.home].z)]).filter(([j, dd]) => dd < 2 && pads[j].s > 0.22 && !frogs.some(o => o !== fr && o.pad === j)); if (near.length) best = near[Math.floor(rnd() * near.length)][0];
          fr.pad = best; const p2 = pads[best]; fr.g.position.set(p2.x, Yp, p2.z); fr.g.rotation.y = rnd() * 6.28; fr.g.visible = true; fr.st = 'sit'; }
      }
    }
    for (const r of ring) { if (r.t > 1.6) { r.m.visible = false; continue; } r.t += dt; const s = 0.05 + r.t * 0.35; r.m.scale.set(s, 1, s); r.m.material.opacity = 0.55 * (1 - r.t / 1.6); }
  }
  // frogs sleep in the mud from the end of October to mid-March, and need a pad to sit on
  const season = on => { if (on === awake) return; awake = on; for (const fr of frogs) { fr.g.visible = on; fr.st = on ? 'sit' : 'gone'; fr.back = on ? 0 : 1e9; } }; 
  return { update, season, fish: F, groups, frogs };
}
