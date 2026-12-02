// Lightmap atlas layout, shared by the offline bake (tools/bake_light.mjs) and the runtime (index.html).
// Every lightmapped quad (zc-build quad()) gets a rectangle of tw x th texels plus a 1-texel border, shelf-packed per
// level in cell order. Pure function of the geometry, so bake and runtime always agree; the bake file stores a
// signature that the runtime checks.

export const LMCFG = { texel: 0.1, pad: 1, max: 4096, emax: 6 };   // emax: irradiance at code 255 (sqrt encoding)

const dist = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export function packLevel(lv, texel = LMCFG.texel) {
  const P = LMCFG.pad, items = [];
  lv.cells.forEach((c, ci) => {
    c.A.qr = new Array(c.A.q.length);
    c.A.q.forEach((q, qi) => {
      const tw = Math.max(2, Math.ceil(dist(q.a, q.b) / texel - 1e-6)), th = Math.max(2, Math.ceil(dist(q.a, q.d) / texel - 1e-6));
      items.push({ ci, qi, tw, th });
    });
  });
  let area = 0; for (const it of items) area += (it.tw + 2 * P) * (it.th + 2 * P);
  const order = items.map((_, i) => i).sort((a, b) => (items[b].th - items[a].th) || (a - b));
  let W = 256; while (W * W < area * 1.12 && W < LMCFG.max) W *= 2;
  for (;;) {
    let x = 0, y = 0, rowH = 0;
    for (const i of order) {
      const it = items[i], w = it.tw + 2 * P, h = it.th + 2 * P;
      if (x + w > W) { y += rowH; x = 0; rowH = 0; }
      it.x0 = x + P; it.y0 = y + P; x += w; rowH = Math.max(rowH, h);
    }
    const used = y + rowH;
    let H = 256; while (H < used) H *= 2;
    if (H <= W || W >= LMCFG.max) {
      for (const it of items) lv.cells[it.ci].A.qr[it.qi] = [it.x0, it.y0, it.tw, it.th];
      return { W, H, texel, nq: items.length, area, sig: `${items.length}:${W}x${H}:${texel}` };
    }
    W *= 2;
  }
}

// Lightmap UVs for an accumulator (vertex-lit vertices get -1). R = accumulator whose quad rects lq refers to.
export function lmUV(A, pack, R = A) {
  const nv = A.lq.length, uv = new Float32Array(nv * 2);
  for (let i = 0; i < nv; i++) {
    const q = A.lq[i];
    if (q < 0) { uv[2 * i] = -1; uv[2 * i + 1] = -1; continue; }
    const r = R.qr[q];
    uv[2 * i] = (r[0] + A.lp[2 * i] * r[2]) / pack.W;
    uv[2 * i + 1] = (r[1] + A.lp[2 * i + 1] * r[3]) / pack.H;
  }
  return uv;
}

// Vertex-lit vertices of a level, in a fixed order (cell order, vertex order): the bake stores one light value pair
// per entry. Returns [{ ci, i }] indices.
export function vertexLitList(lv) {
  const out = [];
  lv.cells.forEach((c, ci) => { for (let i = 0; i < c.A.lq.length; i++) if (c.A.lq[i] < 0) out.push(ci, i); });
  return out;
}

// Per-vertex lightmap rect (uv of the quad's texel area, x0 y0 x1 y1) so the runtime's cubic filter never reads past
// the quad's 1-texel border into a neighbour. Vertex-lit vertices get zeros.
export function lmRect(A, pack, R = A) {
  const nv = A.lq.length, out = new Float32Array(nv * 4);
  for (let i = 0; i < nv; i++) {
    const q = A.lq[i]; if (q < 0) continue;
    const r = R.qr[q];
    out[4 * i] = r[0] / pack.W; out[4 * i + 1] = r[1] / pack.H; out[4 * i + 2] = (r[0] + r[2]) / pack.W; out[4 * i + 3] = (r[1] + r[3]) / pack.H;
  }
  return out;
}
