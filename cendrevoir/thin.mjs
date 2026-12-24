// Cendrevoir: two ways of drawing fewer triangles of a thing without touching it.
// farIndex: a second, coarser set of triangles over the SAME corners, for a creature a few pixels tall: corners that fall in one
// small box, on one bone, one side and one patch of coat (a thin neck keeps its two sides) become the one nearest their middle. Bones, coat and colours go on working.
// tiles: a big indexed mesh drawn as only the runs of its triangles that are wanted (one draw and one multi-draw).
export function farIndex(g, step, keys = []) {
  const p = g.attributes.position, N = g.attributes.normal, ix = g.index.array, by = new Map(), to = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) { let k = Math.floor(p.getX(i) / step + 0.5) + ',' + Math.floor(p.getY(i) / step + 0.5) + ',' + Math.floor(p.getZ(i) / step + 0.5); if (N) k += (N.getX(i) > 0 ? 'l' : 'r') + (N.getY(i) > 0 ? 'u' : 'd'); for (const a of keys) { const q = g.attributes[a]; if (q) k += '|' + Math.round(q.getX(i)); } let L = by.get(k); if (!L) by.set(k, L = []); L.push(i); }
  for (const L of by.values()) { let x = 0, y = 0, z = 0; for (const i of L) { x += p.getX(i); y += p.getY(i); z += p.getZ(i); } x /= L.length; y /= L.length; z /= L.length; let b = L[0], m = 1e9; for (const i of L) { const d = (p.getX(i) - x) ** 2 + (p.getY(i) - y) ** 2 + (p.getZ(i) - z) ** 2; if (d < m) { m = d; b = i; } } for (const i of L) to[i] = b; }
  const out = [], seen = new Set(); for (let i = 0; i < ix.length; i += 3) { const a = to[ix[i]], b = to[ix[i + 1]], c = to[ix[i + 2]]; if (a === b || b === c || a === c) continue; const k = [a, b, c].sort((x, y) => x - y).join(); if (seen.has(k)) continue; seen.add(k); out.push(a, b, c); }
  return p.count < 65536 ? new Uint16Array(out) : new Uint32Array(out);
}
export function tiles(mesh, max) {
  const R = { a: new Int32Array(max), b: new Int32Array(max), o: new Int32Array(max), n: 0, put(i0, n) { if (!n) return; if (R.n && R.a[R.n - 1] + R.b[R.n - 1] === i0) R.b[R.n - 1] += n; else { R.a[R.n] = i0; R.b[R.n++] = n; } }, set() { mesh.geometry.setDrawRange(R.n ? R.a[0] : 0, R.n ? R.b[0] : 0); } };
  let gl = null, md = null;
  mesh.onAfterRender = r => { if (R.n < 2) return; if (!gl) { gl = r.getContext(); md = gl.getExtension('WEBGL_multi_draw'); } const by = mesh.geometry.index.array.BYTES_PER_ELEMENT, ty = by === 4 ? gl.UNSIGNED_INT : gl.UNSIGNED_SHORT; let t = 0; for (let i = 1; i < R.n; i++) { R.o[i] = R.a[i] * by; t += R.b[i]; }
    if (md) md.multiDrawElementsWEBGL(gl.TRIANGLES, R.b, 1, ty, R.o, 1, R.n - 1); else for (let i = 1; i < R.n; i++) gl.drawElements(gl.TRIANGLES, R.b[i], ty, R.o[i]); r.info.update(t, gl.TRIANGLES, 1); };
  return R;
}
