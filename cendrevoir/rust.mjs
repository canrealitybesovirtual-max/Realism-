// Cendrevoir: rust stains under the town's iron (step 22). Rain runs off wrought iron carrying iron oxide and leaves a
// streak on the stone or render below the fixing: dark orange-brown at the top, thinning and paling as it runs down,
// often split into two or three runs, with a halo round the bolt. Under the blade signs' wall plates, the door
// lanterns' brackets, the wall-lamp consoles, and down the canal face of the wharf stairs below each railing post.
// One merged mesh of decals on the wall (2 mm off it), one draw, a 4-variant canvas atlas.
export function makeRust(THREE, scene, P, at) {
  const hs = (a, b) => { const h = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return h - Math.floor(h); };
  const cv = document.createElement('canvas'); cv.width = 128; cv.height = 128; const g = cv.getContext('2d');
  let s = 23; const rn = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let v = 0; v < 4; v++) {                                          // each variant 32 px wide, 128 px down the wall
    const x0 = v * 32, runs = 1 + Math.floor(rn() * 3);
    const halo = g.createRadialGradient(x0 + 16, 6, 0, x0 + 16, 6, 12); halo.addColorStop(0, 'rgba(96,44,14,0.75)'); halo.addColorStop(1, 'rgba(110,56,20,0)');
    g.fillStyle = halo; g.fillRect(x0, 0, 32, 24);
    for (let r = 0; r < runs; r++) {
      let x = x0 + 10 + rn() * 12; const len = 50 + rn() * 76, w0 = 3.5 + rn() * 4;
      for (let y = 4; y < len; y++) { const t = y / len, a = Math.min(0.92, (1 - t) * (1 - t) * 0.95 + 0.08), w = w0 * (1 - t * 0.5) + (rn() - 0.5) * 0.8;
        x += (rn() - 0.5) * 0.5; if (rn() < 0.04) x += (rn() - 0.5) * 2;
        g.fillStyle = `rgba(${140 + rn() * 35 | 0},${62 + rn() * 22 | 0},${18 + rn() * 12 | 0},${a.toFixed(3)})`; g.fillRect(Math.round(x - w / 2), y, Math.max(1, Math.round(w)), 1);
        if (rn() < 0.06) { g.fillStyle = `rgba(70,32,10,${(a * 0.9).toFixed(3)})`; g.fillRect(Math.round(x), y, 1, 2); } }   // darker drips along the run
      g.fillStyle = 'rgba(70,32,10,0.5)'; g.fillRect(Math.round(x) - 1, Math.round(len) - 2, 2, 3);   // where a drop dried at the end
    }
  }
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.magFilter = THREE.NearestFilter;
  const pos = [], nor = [], uv = [];
  for (const d of at) {                                                  // { x, y, z: top centre on the wall, n: outward [nx, nz], w, l }
    const v = Math.floor(hs(d.x * 3, d.z) * 4), rx = -d.n[1], rz = d.n[0], w = d.w / 2, ox = d.n[0] * 0.002, oz = d.n[1] * 0.002;
    const P0 = [d.x - rx * w + ox, d.y, d.z - rz * w + oz], P1 = [d.x + rx * w + ox, d.y, d.z + rz * w + oz], P2 = [P1[0], d.y - d.l, P1[2]], P3 = [P0[0], d.y - d.l, P0[2]];
    const u0 = v / 4 + 0.002, u1 = (v + 1) / 4 - 0.002;
    pos.push(...P0, ...P3, ...P1, ...P1, ...P3, ...P2); for (let i = 0; i < 6; i++) nor.push(d.n[0], 0, d.n[1]);
    uv.push(u0, 1, u0, 0, u1, 1, u1, 1, u0, 0, u1, 0);
  }
  const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  mesh.receiveShadow = true; mesh.renderOrder = 1; scene.add(mesh);
  return { n: at.length };
}
