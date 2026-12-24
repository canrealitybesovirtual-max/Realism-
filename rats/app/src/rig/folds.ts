import * as THREE from 'three';

/**
 * How the skin lies once the joints have bent it. Three turns a normal with the bones alone and leaves out that the bones' shares change
 * from one point to the next. Where a limb folds against the trunk that is most of the truth: the skin there faces the eye while its
 * normal points into the body, the coat grows inward and a bald patch is left. With the change of the four shares along the hair and
 * across it, the vertex shader gets the real surface (Tarini, Panozzo, Sorkine-Hornung 2014).
 */
export function bends(g: THREE.BufferGeometry, index: ArrayLike<number>): void {
  const P = g.getAttribute('position'),
    N = g.getAttribute('normal'),
    J = g.getAttribute('skinIndex'),
    W = g.getAttribute('skinWeight'),
    L = g.getAttribute('lie'),
    n = P.count;
  // Points on a seam of the texture are there twice: both get the whole ring of triangles round them.
  const first = new Int32Array(n),
    seen = new Map<string, number>();
  const at = new Float64Array(n * 3),
    joint = new Uint8Array(n * 4),
    share = new Float64Array(n * 4);
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) at[i * 3 + c] = P.getComponent(i, c);
    for (let k = 0; k < 4; k++) {
      joint[i * 4 + k] = J.getComponent(i, k);
      share[i * 4 + k] = W.getComponent(i, k);
    }
    const key = `${Math.round(at[i * 3]! * 1e5)},${Math.round(at[i * 3 + 1]! * 1e5)},${Math.round(at[i * 3 + 2]! * 1e5)}`;
    first[i] = seen.get(key) ?? i;
    if (first[i] === i) seen.set(key, i);
  }
  const of = (i: number, bone: number): number => {
    for (let k = i * 4; k < i * 4 + 4; k++) if (joint[k] === bone && share[k]! > 0) return share[k]!;
    return 0;
  };
  // The slope of each point's own four shares: that of its triangles, by area.
  const slope = new Float64Array(n * 12),
    area = new Float64Array(n),
    e = new Float64Array(3),
    f = new Float64Array(3),
    x = new Float64Array(3),
    across = [new Float64Array(3), new Float64Array(3)] as const;
  const cross = (o: Float64Array, a: Float64Array, b: Float64Array): void => {
    for (let c = 0; c < 3; c++) o[c] = a[(c + 1) % 3]! * b[(c + 2) % 3]! - a[(c + 2) % 3]! * b[(c + 1) % 3]!;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t]!,
      b = index[t + 1]!,
      d = index[t + 2]!;
    for (let c = 0; c < 3; c++) {
      e[c] = at[b * 3 + c]! - at[a * 3 + c]!;
      f[c] = at[d * 3 + c]! - at[a * 3 + c]!;
    }
    cross(x, e, f);
    const twice = Math.hypot(x[0]!, x[1]!, x[2]!);
    if (twice < 1e-12) continue;
    for (let c = 0; c < 3; c++) x[c] = x[c]! / twice;
    cross(across[0], f, x);
    cross(across[1], x, e);
    // Twice the area times the slope of a share w: across[0] (w_b - w_a) + across[1] (w_d - w_a).
    for (const v of [a, b, d]) {
      const o = first[v]!;
      area[o] = area[o]! + twice;
      for (let k = 0; k < 4; k++) {
        const bone = joint[o * 4 + k]!,
          wa = of(a, bone),
          up = of(b, bone) - wa,
          side = of(d, bone) - wa;
        if (up !== 0 || side !== 0) for (let c = 0; c < 3; c++) slope[o * 12 + k * 3 + c]! += across[0][c]! * up + across[1][c]! * side;
      }
    }
  }
  const along = new Int16Array(n * 4),
    beside = new Int16Array(n * 4),
    hair = new Float64Array(3),
    normal = new Float64Array(3);
  for (let i = 0; i < n; i++) {
    const o = first[i]!;
    for (let c = 0; c < 3; c++) {
      hair[c] = L.getComponent(i, c);
      normal[c] = N.getComponent(i, c);
    }
    cross(x, normal, hair);
    for (let k = 0; k < 4; k++) {
      let s = 0,
        q = 0;
      for (let c = 0; c < 3; c++) {
        const v = slope[o * 12 + k * 3 + c]! / (area[o]! || 1);
        s += v * hair[c]!;
        q += v * x[c]!;
      }
      along[i * 4 + k] = Math.round(THREE.MathUtils.clamp(s / STEEP, -1, 1) * 32767);
      beside[i * 4 + k] = Math.round(THREE.MathUtils.clamp(q / STEEP, -1, 1) * 32767);
    }
  }
  g.setAttribute('along', new THREE.BufferAttribute(along, 4, true));
  g.setAttribute('beside', new THREE.BufferAttribute(beside, 4, true));
}

/** The steepest change of a bone's share that is kept, per metre: from nothing to all of it within a millimetre. */
const STEEP = 1000;

/** `restN`: the normal before the bones, morphs included. Gives fN, the normal, and fD, the way the hair lies, both in model space. */
export const BEND_VERT = /* glsl */ `
  vec3 hair_ = lie.xyz - restN * dot( lie.xyz, restN );
  hair_ /= length( hair_ ) + 1e-5;
  vec3 side_ = cross( restN, hair_ );
  #ifdef USE_SKINNING
    // Where each of the four bones alone would take the point, and which way it would turn the hair.
    mat4x3 to_ = mat4x3( ( boneMatX * skinVertex ).xyz, ( boneMatY * skinVertex ).xyz, ( boneMatZ * skinVertex ).xyz, ( boneMatW * skinVertex ).xyz );
    mat3 home_ = mat3( bindMatrixInverse );
    vec3 mean_ = to_ * skinWeight; to_[ 0 ] -= mean_; to_[ 1 ] -= mean_; to_[ 2 ] -= mean_; to_[ 3 ] -= mean_;
    vec3 fD = ( skinMatrix * vec4( hair_, 0.0 ) ).xyz + home_ * ( to_ * along ) * ${STEEP.toFixed(1)};
    vec3 fN = cross( fD, ( skinMatrix * vec4( side_, 0.0 ) ).xyz + home_ * ( to_ * beside ) * ${STEEP.toFixed(1)} );
    // A head scaled up in a pup carries its hair with it.
    float part = dot( skinWeight, vec4( length( boneMatX * vec4( hair_, 0.0 ) ), length( boneMatY * vec4( hair_, 0.0 ) ),
      length( boneMatZ * vec4( hair_, 0.0 ) ), length( boneMatW * vec4( hair_, 0.0 ) ) ) ) * length( home_[ 0 ] );
  #else
    vec3 fD = hair_, fN = restN; float part = 1.0;
  #endif
  fN = normalize( fN + normalize( objectNormal ) * 1e-3 );
  fD /= length( fD ) + 1e-5;
`;
