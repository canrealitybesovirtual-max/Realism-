import { BufferAttribute, BufferGeometry, Color, Matrix4, Vector3 } from 'three';

/** How a piece of merged geometry looks: linear colour, roughness, metalness, ambient occlusion and one extra number (ply edge, speckle...). */
export interface Look { color?: Color | ((p: Vector3, n: Vector3, i: number) => Color); rough?: number; metal?: number; ao?: number | ((p: Vector3, n: Vector3) => number); extra?: number; /** metres per texture tile are the material's; this turns the grain */ grain?: 'x' | 'y' | 'z'; uv?: 'keep' | 'box'; /** repeats the texture this many times finer */ fine?: number }

const p = new Vector3(), n = new Vector3(), lp = new Vector3(), ln = new Vector3(), m3 = new Matrix4(), WHITE = new Color(1, 1, 1);

/** Collects parts that share a material into one geometry, so a furnished cage stays a handful of draw calls. */
export class Bucket {
  private pos: number[] = []; private nor: number[] = []; private uv: number[] = []; private col: number[] = []; private surf: number[] = []; private idx: number[] = [];
  get empty(): boolean { return this.idx.length === 0; }
  get triangles(): number { return this.idx.length / 3; }
  get count(): number { return this.pos.length / 3; }

  add(g: BufferGeometry, at: Matrix4, look: Look = {}): this {
    const P = g.attributes.position!, N = g.attributes.normal!, U = g.attributes.uv, base = this.pos.length / 3, keep = look.uv === 'keep' && U, grain = look.grain ?? 'x';
    m3.copy(at).invert().transpose();
    for (let i = 0; i < P.count; i++) {
      lp.fromBufferAttribute(P, i); ln.fromBufferAttribute(N, i); p.copy(lp).applyMatrix4(at); n.copy(ln).transformDirection(m3);
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z);
      if (keep) this.uv.push(U!.getX(i), U!.getY(i)); else boxUv(lp, ln, grain, look.fine ?? 1, this.uv);
      const c = typeof look.color === 'function' ? look.color(lp, ln, i) : look.color ?? WHITE; this.col.push(c.r, c.g, c.b);
      this.surf.push(look.rough ?? 0.6, look.metal ?? 0, typeof look.ao === 'function' ? look.ao(lp, ln) : look.ao ?? 1, look.extra ?? 0);
    }
    const I = g.index, flip = at.determinant() < 0;
    const count = I ? I.count : P.count;
    for (let i = 0; i < count; i += 3) { const a = I ? I.getX(i) : i, b = I ? I.getX(i + 1) : i + 1, c = I ? I.getX(i + 2) : i + 2; this.idx.push(base + a, base + (flip ? c : b), base + (flip ? b : c)); }
    return this;
  }
  build(): BufferGeometry { return Bucket.join([this]); }
  /** One geometry out of several collections, in order. */
  static join(all: readonly Bucket[]): BufferGeometry {
    const g = new BufferGeometry(), n = all.reduce((s, b) => s + b.pos.length / 3, 0), index = new (n > 65535 ? Uint32Array : Uint16Array)(all.reduce((s, b) => s + b.idx.length, 0));
    const f = (of: (b: Bucket) => number[], k: number): BufferAttribute => { const a = new Float32Array(n * k); let at = 0; for (const b of all) { const s = of(b); a.set(s, at); at += s.length; } return new BufferAttribute(a, k); };
    g.setAttribute('position', f(b => b.pos, 3)); g.setAttribute('normal', f(b => b.nor, 3)); g.setAttribute('uv', f(b => b.uv, 2)); g.setAttribute('color', f(b => b.col, 3)); g.setAttribute('aSurf', f(b => b.surf, 4));
    let at = 0, base = 0; for (const b of all) { for (let i = 0; i < b.idx.length; i++) index[at++] = base + b.idx[i]!; base += b.pos.length / 3; }
    g.setIndex(new BufferAttribute(index, 1)); g.computeBoundingSphere();
    return g;
  }
}

/** Texture coordinates in metres from the face a point lies on; the grain axis runs along U. */
function boxUv(q: Vector3, nn: Vector3, grain: 'x' | 'y' | 'z', k: number, out: number[]): void {
  const ax = Math.abs(nn.x), ay = Math.abs(nn.y), az = Math.abs(nn.z), f = ay >= ax && ay >= az ? 'y' : ax >= az ? 'x' : 'z';
  const rest = f === 'y' ? (['x', 'z'] as const) : f === 'x' ? (['z', 'y'] as const) : (['x', 'y'] as const), along = f === grain ? rest[0] : grain, across = rest[0] === along ? rest[1] : rest[0];
  // Every face starts somewhere else in the texture, so opposite sides are not copies of each other.
  const o = f === 'y' ? 0 : f === 'x' ? 0.37 : 0.71;
  out.push(q[along] * k + o, q[across] * k + o * 0.6 + (nn[f] < 0 ? 0.23 : 0));
}

export const lin = (hex: number): Color => new Color(hex);
export const at = (x: number, y: number, z: number, ry = 0, rx = 0, rz = 0, s = 1): Matrix4 => { const m = new Matrix4().makeRotationY(ry); if (rx) m.multiply(new Matrix4().makeRotationX(rx)); if (rz) m.multiply(new Matrix4().makeRotationZ(rz)); if (s !== 1) m.scale(new Vector3(s, s, s)); m.setPosition(x, y, z); return m; };
