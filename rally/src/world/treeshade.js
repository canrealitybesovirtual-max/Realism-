// The trees' shade past the shadow maps, all live chunks in one texture (src/gen/treeshade.js makes the patches). The
// texture repeats over the world: a chunk writes at its own place modulo the size, which is longer than the streamed
// ground, so nothing is ever scrolled. Patches overlap (a shade reaches into the next chunk): they are whole numbers
// that are added when a chunk arrives and taken off again when it leaves.
import * as THREE from 'three';
import { NC, NS, UNIT, TEXEL, patchOrigin } from '../gen/treeshade.js';

const SUNNY = 0.14;   // sunlight that gets through the closest stand
const LUT = new Uint8Array(4096).map((_, i) => Math.round(255 * (SUNNY + (1 - SUNNY) * Math.exp(-i / UNIT))));
export class TreeShade {
  // reach: longest stretch of streamed ground along one axis (m); sun: LOOK.sunDir; U: the ground materials' uniforms
  constructor(reach, sun, aniso, U) {
    this.N = (Math.ceil(reach / (NC * TEXEL)) + 1) * NC; this.ax = -sun.x; this.az = -sun.z;
    this.sum = new Uint16Array(this.N * this.N); this.px = new Uint8Array(this.N * this.N).fill(255);
    const t = this.tex = new THREE.DataTexture(this.px, this.N, this.N, THREE.RedFormat); t.unpackAlignment = 1;
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(4, aniso || 1); t.needsUpdate = true;
    U.uShT.value = t; U.uShS.value = 1 / (this.N * TEXEL);
  }
  add(cx, cz, d, sign = 1) {
    const N = this.N, x0 = patchOrigin(cx, this.ax), z0 = patchOrigin(cz, this.az), S = this.sum, P = this.px;
    for (let j = 0; j < NS; j++) { const row = (((z0 + j) % N) + N) % N * N;
      for (let i = 0; i < NS; i++) { const v = d[j * NS + i]; if (!v) continue; const k = row + (((x0 + i) % N) + N) % N; P[k] = LUT[Math.min(4095, S[k] += sign * v)]; } }
    this.dirty = true;
  }
  // every frame: at most four uploads a second however many chunks come and go (under 1 MB on Quest, with its mips)
  flush() { const t = performance.now(); if (this.dirty && t - (this.t ?? -1e9) > 250) { this.dirty = false; this.t = t; this.tex.needsUpdate = true; } }
}
