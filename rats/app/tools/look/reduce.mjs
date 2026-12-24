// Coarser versions of a mesh that use its own vertices: only the index changes, so skin, coat and shadow of a rat share one set of
// vertices, weights and morphs. Folds and the turn of the surface count as much as its place. So does the joint each point moves about
// (its bones' joints, by their shares): a mesh that is true at rest but coarse where the bones change over tears the coat off the skin
// in every fold.
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js';

/** P, N: places and normals; J, W: four bones and their shares (0..1) per vertex; joints: where each bone turns. */
export async function reducer(P, N, J, W, joints) {
  await MeshoptSimplifier.ready;
  const n = P.length / 3,
    more = new Float32Array(n * 6);
  let lo = Infinity,
    hi = -Infinity;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < 3; c++) more[i * 6 + c] = N[i * 3 + c];
    for (let k = 0; k < 4; k++) for (let c = 0; c < 3; c++) more[i * 6 + 3 + c] += joints[J[i * 4 + k]].at[c] * W[i * 4 + k];
    lo = Math.min(lo, P[i * 3 + 2]);
    hi = Math.max(hi, P[i * 3 + 2]);
  }
  // The simplifier measures places against the longest side of the mesh, everything else as it is. A millimetre between joints moves the
  // skin far more in a fold than a millimetre of its own.
  const metre = 8 / (hi - lo);
  /** slack: how far the new surface may leave the old one, metres. Whichever limit is met first ends it. */
  return (index, triangles, slack) =>
    MeshoptSimplifier.simplifyWithAttributes(
      Uint32Array.from(index),
      P,
      3,
      more,
      6,
      [0.4, 0.4, 0.4, metre, metre, metre],
      null,
      Math.min(triangles * 3, index.length),
      slack,
      ['ErrorAbsolute'],
    )[0];
}
