// Spatial chunk streaming. Workers generate; the main thread turns results into meshes under a
// per-frame time budget. Chunks are requested nearest-first around a point that leads the car
// by its velocity, upgraded / downgraded in LOD without holes (the old mesh stays until the new
// one is in), and dropped 4 s after leaving the radius. Generated data is cached (LRU).
// Draw calls and upload hitches (Quest perf):
//  - far terrain (LOD 2 / 3: no road, no shadows) is not one mesh per chunk: each 4 x 4 block of chunks is one
//    mesh with a fixed slot per chunk; a chunk arriving / changing LOD writes only its slot (bufferSubData) and
//    the block's compact index, so ~40 far chunks are ~6 draws and nothing uploads a whole buffer mid-drive
//    (empty blocks go back to a pool with their GPU buffers).
//  - near chunks (LOD 0 / 1) built while driving reach the GPU over several frames: an uploader mesh (drawn
//    with an empty range, so three uploads its attributes without drawing) carries ~100 KB of the new
//    chunk's attributes per frame; the chunk replaces the old one (or its block slot) once all of it is up.
import * as THREE from 'three';
import { CHUNK, KIND, IREC, LOD_STEP } from '../gen/chunk.js';
import { addSolids } from './solids.js';
import { VegPool } from './vegpool.js';
import { FARFADE } from '../render/veg.js';
import { SWU, SWARD_GLSL } from '../render/sward.js';
import { ViewCone, VIEWU, VIEW_GLSL } from './viewcone.js';

// draw the plants of kind a as kind b (both without colliders: solids are told apart by their place in the list)
function joinKinds(veg, a, b) {
  const i = KIND.indexOf(a), j = KIND.indexOf(b), A = veg[i], B = veg[j]; if (!A) return;
  const out = new Float32Array(A.length + (B?.length || 0)); if (B) out.set(B); out.set(A, B?.length || 0); veg[j] = out; veg[i] = null;
}

const FAR_SLICE = 4096;          // horizon vertices uploaded per frame during a rebuild (~160 KB)
const farSphere = d => new THREE.Sphere(new THREE.Vector3(d.bs[0], d.bs[1], d.bs[2]), d.bs[3]);
const FAR_D = 1500;                // m: past the streamed terrain on every profile (view 1100 m on PC); farMaterial
const RINGS = [75, 260, 620];     // LOD 0 / 1 / 2 boundaries (m); beyond = LOD 3
const BLK = 4, BN = CHUNK / LOD_STEP[2] + 1;                      // far blocks: 4 x 4 chunks; LOD 2 grid side
const SLOT_V = BN * BN + 4 * (BN - 1), SLOT_I = (BN - 1) ** 2 * 6 + 4 * (BN - 1) * 12;   // grid + skirt ring (src/gen/chunk.js)
const STAGE_BYTES = 110 * 1024;   // near-chunk upload per frame
const posKey = (x, z) => Math.round(x * 20) * 1e7 + Math.round(z * 20);
export class Chunks {
  constructor(scene, world, mats, lib, q) {
    Object.assign(this, { scene, world, mats, lib, q });
    this.live = new Map(); this.pending = new Map(); this.cache = new Map(); this.inbox = [];
    this.gen = 0; this.stats = { gen: 0, genMs: 0, buildMs: 0, live: 0, instances: 0, queued: 0 };
    this.focus = new THREE.Vector3(); this.workers = [];
    const n = q.workers;
    this.ready = Promise.all(Array.from({ length: n }, () => new Promise(res => {
      const w = new Worker(new URL('../gen/worker.js', import.meta.url), { type: 'module' });
      w.busy = 0; w.onmessage = e => { if (e.data.type === 'ready') { this.roadMs = e.data.ms; res(); } else if (e.data.type === 'far') this.onFar(e.data); else this.onChunk(w, e.data); };
      w.onerror = e => console.error('worker', e.message); w.postMessage({ type: 'init', world });
      this.workers.push(w);
    })));
    this.colliders = new Map();   // chunk key -> obstacle list for physics (src/world/solids.js)
    this.near = []; this.nearX = this.nearZ = 1e9;   // the ones around the car (obstacles())
    this.felled = new Map(); this.falling = []; this.fallT = 0;   // stems the car has flattened: position key -> { dx, dz, a }
    this.blocks = new Map(); this.blockOf = new Map(); this.blockPool = []; this.stageQ = [];   // far blocks, staged near chunks
    this.cone = new ViewCone(q); this.liveN = new Map(); this.frameN = 0;   // view-direction budget (src/world/viewcone.js)
    this.veg = new VegPool(scene, lib, q, o => this.onAdd?.(o), this.cone);   // vegetation: global instancing, per-instance LOD bands
    // far forest handover: impostors dither out over a band 150 .. 70 m inside the radius actually streamed in that
    // direction (viewcone.js VIEWU.uViewR, viewBand) while the horizon canopy rises over the same band, so trees of
    // chunks arriving / leaving at the edge are never seen, whatever the view budget does. Small trees thin out per
    // tree from the old LOD 2 ring on (FARFADE.zw; was: dropped with the chunk LOD), sooner beside the view.
    const ring = RINGS[1] * q.lodScale;
    FARFADE.value.set(1e9, 1e9 + 1, ring * 0.9, ring * 0.9);
  }
  key(cx, cz) { return cx + ',' + cz; }
  // Horizon: one coarse mesh out to q.farField, rebuilt (in a worker) every 700 m of travel.
  farUpdate(pos) {
    if (!this.q.farField || this.farBusy) return;
    if (this.farAt && Math.hypot(pos.x - this.farAt.x, pos.z - this.farAt.z) < 700) return;
    this.farBusy = true; this.farAt = pos.clone();
    // centre snapped to the grid step: every rebuild samples the same world points (the canopy outline does not shift)
    const res = 160, step = this.q.farField * 2 / res;
    this.workers[0].postMessage({ type: 'far', x: Math.round(pos.x / step) * step, z: Math.round(pos.z / step) * step, size: this.q.farField * 2, res });
  }
  // horizon material; fringe: the crown fringe pass (below)
  farMaterial(fringe) {
    // The coarse horizon grid (50-110 m cells) is never drawn inside the far-band handover (viewcone.js viewBand of the
    // radius streamed in that direction: the impostors are still whole there); out to that radius R its bare ground
    // sinks 6 m under the real terrain, only the canopy shows. The canopy (aCan: the stand's tree height,
    // src/gen/chunk.js standCanopy) rises over the handover band, where the impostors dither out, so the forest's
    // outline is handed over at the same height, not dropped at the chunk edge. The radius follows the view budget
    // (long ahead, short beside / behind) and only ever covers chunks that are drawn.
    // Ground (owner: "the far ridge is flat grey"): the sward / desert tone of the near terrain (src/render/sward.js: no
    // colour step where the streamed ground ends) with value noise 25-400 m, rock on steep ground broken by noise and
    // strata, darker than the soil; forest colour from the canopy cover.
    // Crown fringe (owner: "the distant treeline is jagged every 50 m"; "white dots along the ridge"): the canopy sheet
    // stands at 0.92 x the stand height and a second draw of the forested cells (worker 'fidx') at 1.1 x, cut to crown
    // discs on a 4.5 m jittered grid (one hash per pixel, no texture): the outline against the sky and over ridges is
    // the tops of crowns at tree spacing. Far away the crown cell doubles per level wherever a crown would be under
    // ~3 px wide, so the outline never becomes sub-pixel noise. Crowns are dark conifer green with their own tint and
    // a rounded shade (lit top, dark rim), never the ground colour under them (on rocky crests that made them pale
    // grey: the "snow" band), no specular, and a hard cut (no alpha to coverage: an alpha below 1 written to the XR
    // eye buffer composites as a light speckle in the headset).
    // no polygon offset: at grazing angles it pushed the raised canopy behind the real terrain (bare ground sinks 6 m instead)
    const m = new THREE.MeshStandardMaterial({ roughness: 1 }), biome = this.world.biome;
    // The gap between the two sheets shows the sky under the tops on a crest: more than a pixel or two high it is a dashed
    // white rim, so from 400 to 750 m the tops settle into the sheet. Past 1.3 km the sheet alone draws the forest, in one soft
    // tone whose outline keeps the slight roughness of its own vertices (worker.js FRINGE_R follows this distance).
    const raise = fringe ? 'mix(1.1, .93, smoothstep(400., 750., d))' : '.92';
    // conifer green, a little lighter in the deciduous / young patches; snow biome: with the snow the near trees carry
    const canopy = `mix(mix(vec3(.030, .046, .029), vec3(.045, .062, .033), smoothstep(.55, .8, m1)), vec3(.42, .45, .47), ${biome === 'snow' ? '.62 + .25 * m2' : '0.'})`;
    m.onBeforeCompile = s => {
      Object.assign(s.uniforms, VIEWU, SWU);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aCan, aRock; varying float vRock, vMelt; varying vec3 vFarW; varying float vCan; varying vec3 vFarN;' + VIEW_GLSL)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          { vec3 wp = (modelMatrix * vec4(transformed, 1.)).xyz; vec2 dv = wp.xz - cameraPosition.xz; float d = length(dv), R = viewR(dv); vec2 bd = viewBand(R);
            float o = smoothstep(bd.x, bd.y, d), sink = 6. * (1. - smoothstep(R, R + 150., d)); vFarN = normal; vMelt = smoothstep(650., 1300., d);
            transformed.y += aCan * o * ${raise} - sink * (1. - o * clamp(aCan / 3., 0., 1.)); vCan = aCan * o / 16.; }`)
        .replace('#include <project_vertex>', `#include <project_vertex>
          vRock = aRock; vFarW = (modelMatrix * vec4(transformed, 1.)).xyz;
          // A 24-bit depth buffer with the near plane at the driver's nose steps by ~100 m at 9 km: far hills cut each other
          // in blocks. Nothing but this mesh lies past ${FAR_D} m, so from there on it spreads the rest of the range evenly (~24 m on PC, ~11 m on Quest).
          if (gl_Position.w > ${FAR_D}.) gl_Position.z = gl_Position.w * mix(projectionMatrix[3][2] / ${FAR_D}. - projectionMatrix[2][2], 1., min((gl_Position.w - ${FAR_D}.) / ${(this.q.farField * 1.5).toFixed(1)}, .98));`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
          varying vec3 vFarW; varying float vCan, vRock, vMelt; varying vec3 vFarN;
          ${VIEW_GLSL}${SWARD_GLSL}
          float fhash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float vnoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
            return mix(mix(fhash(i), fhash(i + vec2(1., 0.)), f.x), mix(fhash(i + vec2(0., 1.)), fhash(i + 1.), f.x), f.y); }
          float crowns(vec2 p) { vec2 i = floor(p), f = fract(p); float d = 9.;
            for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y), o = vec2(fhash(i + g), fhash(i + g + 7.3)); d = min(d, length(g + o - f)); }
            return d; }
          // crown disc on a jittered grid: x coverage (edge antialiased, sharpened below), y shade (rounded crown: lit top,
          // dark rim), z the crown's own tint; open stands: smaller crowns
          vec3 farCrown(vec2 cp, float open) { vec2 ci = floor(cp), cc = ci + .2 + .6 * vec2(fhash(ci), fhash(ci + 3.1));
            float r = length(cp - cc) / ((.36 + .2 * fhash(ci + 5.7)) * open), w = length(dFdx(cp)) * 2. + .02;
            return vec3(1. - smoothstep(1. - w, 1. + w, r), 1.15 - .55 * r * r, .8 + .4 * fhash(ci + 9.1)); }`)
        .replace('void main() {', 'void main() {\n { vec2 dv = vFarW.xz - cameraPosition.xz; if (length(dv) < viewBand(viewR(dv)).x) discard; }')
        .replace('#include <color_fragment>', fringe ? `#include <color_fragment>
          { if (vCan <= .002 || vMelt > .99) discard;
            // crown size by screen width (dFdx: across the view, not foreshortened): each level doubles the cell where a
            // crown would get under ~3 px (far crowns stand together as clumps), crossfaded between levels
            float lv = max(0., log2(length(dFdx(vFarW.xz)) / (4.5 * .35))), l0 = floor(lv), op = mix(.6, 1., clamp(vCan * 3., 0., 1.));
            vec3 c0 = farCrown(vFarW.xz / (4.5 * exp2(l0)), op), c1 = farCrown(vFarW.xz / (4.5 * exp2(l0 + 1.)), op), c = mix(c0, c1, lv - l0);
            if (c.x < .5) discard;
            // the canopy sheet's own green; far crowns lose their own light and dark: dark crowns of a
            // pixel or two on a lighter sheet read as pepper on the hills. What stays is the ragged outline.
            float m1 = vnoise(vFarW.xz / 380.), m2 = vnoise(vFarW.xz / 95. + 17.), k = smoothstep(.2, 2., lv);
            vec3 can = ${canopy} * (.85 + .3 * m2);
            diffuseColor.rgb = can * mix(c.z * c.y, 1., max(k * .85, vMelt)) * mix(1., .86, vMelt); }` : `#include <color_fragment>
          { float m1 = vnoise(vFarW.xz / 380.), m2 = vnoise(vFarW.xz / 95. + 17.), m3 = vnoise(vFarW.xz / 24. + 5.);
            float cf = clamp(vCan * 3., 0., 1.), sl = 1. - normalize(vFarN).y;
            diffuseColor.rgb = ${biome === 'snow' ? 'vec3(.78, .805, .84)' : 'swardTone(vFarW.xz, 1. - sl * .8) * .82'} * (.80 + .26 * m1 + .14 * m2)${biome === 'snow' ? '' : ' * mix(1., .72 + .5 * swGrain(vFarW.xz, sqrt(length(dFdx(vFarW.xz)) * length(dFdy(vFarW.xz)))), 1. - .8 * smoothstep(500., 2200., length(vFarW - cameraPosition)))'};   // macro tone and grain: no flat sheet; the grain is a few pixels wide at any distance, so it dies away where the air would have blurred it
            // rock where the ground is steep, broken by noise, banded by strata; never where the canopy stands
            float rk = smoothstep(.3, .55, max(sl, vRock * .5) + (m2 - .5) * .3 + (m3 - .5) * .16) * (1. - cf);
            vec3 rock = ${biome === 'desert' ? 'vec3(.185, .108, .068)' : 'vec3(.15, .143, .13)'} * (.75 + .4 * m3) * (.85 + .3 * smoothstep(.3, .7, fract(vFarW.y / 7. + m2 * .8)));
            diffuseColor.rgb = mix(diffuseColor.rgb, rock, rk * .85);
            // canopy: conifer green, a little lighter in the deciduous / young patches; crown speckle (lit crowns, dark
            // gaps) fading to its mean where a crown gets under ~1 px (no shimmer)
            vec3 can = ${canopy} * (.85 + .3 * m2);
            diffuseColor.rgb = mix(diffuseColor.rgb, can, cf);
            vec2 cp = vFarW.xz / 4.2; float px = length(fwidth(cp)), vis = 1. - smoothstep(.35, 1.1, px);
            float c = crowns(cp), crown = 1. - smoothstep(.25, .75, c);   // 1 on a crown, 0 in the gaps
            diffuseColor.rgb *= mix(1., mix(.45, 1.25, crown), cf * vis) * (1. - .14 * cf); }`)   // the sheet is what shows between the crowns: a little darker than they are
        // a canopy is porous, not a smooth surface: seen at a grazing angle its Fresnel sky reflection made the
        // far forest as pale as bare ground (the impostors cut theirs the same way, src/render/veg.js)
        .replace('#include <lights_fragment_end>', fringe ? `#include <lights_fragment_end>
          reflectedLight.directSpecular *= 0.; reflectedLight.indirectSpecular *= 0.;
          { float cf = clamp(vCan * 2., 0., 1.); reflectedLight.directDiffuse *= 1. - .45 * cf; reflectedLight.indirectDiffuse *= 1. - .45 * cf; }` : `#include <lights_fragment_end>
          // rough ground shadows itself at a grazing angle: toward a low sun the smooth-surface specular is ~5 x its diffuse light
          { float cf = clamp(vCan * 2., 0., 1.); reflectedLight.directSpecular *= .05; reflectedLight.indirectSpecular *= .05;
            reflectedLight.directDiffuse *= 1. - .45 * cf; reflectedLight.indirectDiffuse *= 1. - .45 * cf; }   // crowns shade each other (the impostors' darkness)`);
    };
    m.customProgramCacheKey = () => (fringe ? 'far21f' : 'far21') + (biome === 'snow' || biome === 'desert' ? biome : '');
    return m;
  }
  onFar(d) {
    this.farBusy = false;
    if (!this.farMat) { this.farMat = this.farMaterial(false); this.farFrMat = this.farMaterial(true);
      // the fringe is only an outline: were its depth written, the PC's ambient occlusion would blacken every gap between
      // two far crowns (the sheet 3 m behind) into a single dark pixel, pepper on the hills
      this.farFrMat.depthWrite = false; }
    // Double buffer: the grid is the same every rebuild (same vertex count, same index), so a rebuild is written
    // into the hidden geometry a slice per frame (bufferSubData) and swapped in when all of it is on the GPU;
    // a new 26k-vertex geometry uploaded whole (~1.7 MB with its index) was a frame spike every 700 m.
    // Each geometry has a fringe twin (userData.fr: same attributes, own full-size index holding the forested
    // cells first, drawn up to nf); its index is written in slices after the vertices.
    const n = d.pos.length / 3, A = [['position', d.pos, 3], ['normal', d.nor, 3], ['aRock', d.col, 1], ['aCan', d.can, 1]];
    if (!this.far || !this.farBack || this.farBack.attributes.position.count !== n) {
      const idx = new THREE.BufferAttribute(d.idx, 1);
      const mk = copy => { const g = new THREE.BufferGeometry(); for (const [k, a, sz] of A) g.setAttribute(k, new THREE.BufferAttribute(copy ? a.slice() : a, sz).setUsage(THREE.DynamicDrawUsage)); g.setIndex(idx);
        const f = g.userData.fr = new THREE.BufferGeometry(); for (const k of Object.keys(g.attributes)) f.setAttribute(k, g.attributes[k]);
        f.setIndex(new THREE.BufferAttribute(copy ? d.fidx.slice() : d.fidx, 1).setUsage(THREE.DynamicDrawUsage)); return g; };
      if (this.far) { this.scene.remove(this.far, this.farUp, this.farFr, this.farUpF); for (const g of [this.far.geometry, this.farBack]) { g.userData.fr.dispose(); g.dispose(); } }
      const g = mk(true); g.boundingSphere = farSphere(d); g.userData.fr.boundingSphere = g.boundingSphere; g.userData.fr.setDrawRange(0, d.nf);
      this.far = new THREE.Mesh(g, this.farMat); this.far.position.set(d.x, 0, d.z); this.far.renderOrder = -0.5;
      this.farFr = new THREE.Mesh(g.userData.fr, this.farFrMat); this.farFr.position.copy(this.far.position); this.farFr.renderOrder = -0.4;   // after the sheet it is tested against
      // the uploaders: the back geometry (and its fringe twin), drawn with an empty range (no draw call) so three
      // uploads their pending ranges every frame; in the scene from the start so the first (whole) upload happens while loading
      this.farBack = mk(false); this.farUp = new THREE.Mesh(this.farBack, this.farMat); this.farUp.frustumCulled = false; this.farUp.geometry.setDrawRange(0, 0);
      this.farUpF = new THREE.Mesh(this.farBack.userData.fr, this.farFrMat); this.farUpF.frustumCulled = false; this.farUpF.geometry.setDrawRange(0, 0);
      this.farUp.onBeforeRender = () => { if (this.farQ) this.farQ.up = this.farQ.v; };
      this.farUpF.onBeforeRender = () => { if (this.farQ) this.farQ.fup = this.farQ.fv; };
      this.farQ = null; this.scene.add(this.far, this.farFr, this.farUp, this.farUpF); for (const o of [this.far, this.farFr, this.farUp, this.farUpF]) this.onAdd?.(o);
      return;
    }
    this.farQ = { d, A, n, v: 0, up: 0, fv: 0, fup: 0 };
  }
  // one slice of a pending horizon rebuild per frame (vertices, then the fringe index); swap once the renderer has uploaded all of it
  farStep() {
    const F = this.farQ; if (!F) return;
    const g = this.farBack;
    if (F.v < F.n) {
      const e = Math.min(F.n, F.v + FAR_SLICE);
      for (const [k, a, sz] of F.A) { const at = g.attributes[k]; at.array.set(a.subarray(F.v * sz, e * sz), F.v * sz); at.addUpdateRange(F.v * sz, (e - F.v) * sz); at.needsUpdate = true; }
      F.v = e; return;
    }
    if (F.fv < F.d.nf) {
      const fi = g.userData.fr.index, e = Math.min(F.d.nf, F.fv + FAR_SLICE * 6);
      fi.array.set(F.d.fidx.subarray(F.fv, e), F.fv); fi.addUpdateRange(F.fv, e - F.fv); fi.needsUpdate = true;
      F.fv = e; return;
    }
    if (F.up < F.n || F.fup < F.d.nf) return;
    const front = this.far.geometry;
    g.setDrawRange(0, Infinity); g.boundingSphere = farSphere(F.d); g.userData.fr.boundingSphere = g.boundingSphere; g.userData.fr.setDrawRange(0, F.d.nf);
    this.far.geometry = g; this.farFr.geometry = g.userData.fr; this.far.position.set(F.d.x, 0, F.d.z); this.farFr.position.copy(this.far.position);
    front.setDrawRange(0, 0); front.userData.fr.setDrawRange(0, 0); this.farBack = this.farUp.geometry = front; this.farUpF.geometry = front.userData.fr; this.farQ = null;
  }
  lodFor(d) { const s = this.q.lodScale; return d < RINGS[0] * s ? 0 : d < RINGS[1] * s ? 1 : d < RINGS[2] * s ? 2 : 3; }
  // LOD with hysteresis: a live chunk keeps its LOD while it is within 10 % of the ring it crossed (no flicker on head turns)
  lodAt(d, cur) { const l = this.lodFor(d); if (cur === undefined || l === cur) return l; return cur >= this.lodFor(d / 1.1) && cur <= this.lodFor(d * 1.1) ? cur : l; }
  nkey(cx, cz) { return (cx + 50000) * 100000 + cz + 50000; }
  update(pos, vel, budgetMs = 4) {
    this.pcell = [Math.floor(pos.x / CHUNK), Math.floor(pos.z / CHUNK)];
    this.focus.copy(pos).addScaledVector(vel, 2.0); this.farUpdate(pos); this.farStep(); this.stageStep();   // predictive: where the car will be in 2 s
    // view budget (src/world/viewcone.js): the wanted radius and the LOD distance depend on the angle to the view
    // direction (long and fine ahead, short and coarse beside, the near ring behind); a live chunk is kept to 1.12 x
    // the radius (hysteresis)
    const V = this.cone, f = this.focus, cr = Math.ceil((V.R.f * 1.12 + CHUNK) / CHUNK), fcx = Math.floor(f.x / CHUNK), fcz = Math.floor(f.z / CHUNK);
    const want = [], fr = this.frameN = (this.frameN + 1) | 0;
    for (let a = -cr; a <= cr; a++) for (let b = -cr; b <= cr; b++) {
      const cx = fcx + a, cz = fcz + b, mx = (cx + 0.5) * CHUNK, mz = (cz + 0.5) * CHUNK;
      const d = Math.max(0, Math.hypot(mx - f.x, mz - f.z) - CHUNK * 0.5), dx = mx - pos.x, dz = mz - pos.z, live = this.live.get(this.key(cx, cz));
      if (d > V.radius(dx, dz) * (live ? 1.12 : 1)) continue;
      // lead the ring a little ahead of the car so LOD0 arrives before you do
      const de = Math.max(0, Math.hypot(dx, dz) - CHUNK * 0.7) * V.lodK(dx, dz);
      want.push({ cx, cz, d: d * V.lodK(dx, dz), lod: this.lodAt(de, live?.lod), live });
    }
    want.sort((a, b) => a.d - b.d);
    const now = performance.now(); const wanted = new Set();
    for (const c of want) {
      const k = this.key(c.cx, c.cz); wanted.add(k);
      const live = c.live; if (live) { live.seen = now; live.want = fr; }
      if (live && live.lod === c.lod) continue;
      const pk = k + ':' + c.lod; if (this.pending.has(pk)) continue;
      const cached = this.cache.get(pk); if (cached) { this.inbox.push(cached); this.pending.set(pk, 1); continue; }
      const w = this.workers.reduce((a, b) => (a.busy <= b.busy ? a : b));
      if (w.busy >= 2) continue;
      w.busy++; this.pending.set(pk, 1); w.postMessage({ type: 'chunk', cx: c.cx, cz: c.cz, lod: c.lod, key: pk, gen: this.gen });
    }
    for (const [k, c] of this.live) if (!wanted.has(k) && now - c.seen > 4000) this.drop(k);
    // radius streamed per direction, for the far-band handover and the horizon mesh (every 2nd frame)
    if (this.eye && (fr & 1) === 0) {
      const dt = Math.min(0.25, (now - (this.measT || now)) / 1000); this.measT = now;
      V.measure(this.eye, (cx, cz) => { const c = this.liveN.get(this.nkey(cx, cz)); return !c || !(c.group || c.slot) ? 0 : c.want === fr ? 2 : 1; }, CHUNK, dt, V.R.f * 1.12 + CHUNK);
    }
    // build what arrived, within budget
    // once the start area is in, at most one chunk per frame: each build's buffers upload to the GPU on the
    // next render, so several in one frame stacked into a hitch (the ms budget only sees the CPU side)
    const t0 = performance.now(); let nb = 0;
    while (this.inbox.length && performance.now() - t0 < budgetMs && (nb < 1 || !this.streaming)) { this.build(this.inbox.shift()); nb++; }
    if (!this.streaming && this.live.size > 12 && this.pending.size === 0) this.streaming = true;
    this.stats.buildMs = performance.now() - t0; this.stats.live = this.live.size; this.stats.queued = this.pending.size; this.stats.staged = this.stageQ.length;
  }
  onChunk(w, d) { w.busy--; this.stats.gen++; this.stats.genMs = this.stats.genMs * 0.9 + d.ms * 0.1; this.cache.set(d.key, d); if (this.cache.size > 160) this.cache.delete(this.cache.keys().next().value); this.inbox.push(d); }
  build(d) {
    this.pending.delete(d.key);
    const k = this.key(d.cx, d.cz), old = this.live.get(k);
    const T = d.terrain, far = d.lod >= 2 && !d.road && T.pos.length <= SLOT_V * 3 && T.idx.length <= SLOT_I;
    let g = null;
    if (!far) {
      g = new THREE.Group(); g.position.set(d.cx * CHUNK, 0, d.cz * CHUNK);
      const tg = new THREE.BufferGeometry();
      tg.setAttribute('position', new THREE.BufferAttribute(T.pos, 3)); tg.setAttribute('normal', new THREE.BufferAttribute(T.nor, 3));
      const ib = new THREE.InterleavedBuffer(T.mat, 8);   // 8 ground-layer weights (u8) -> aMat, aMat2
      tg.setAttribute('aMat', new THREE.InterleavedBufferAttribute(ib, 4, 0, true)); tg.setAttribute('aMat2', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
      tg.setAttribute('aAux', new THREE.BufferAttribute(T.aux, 3)); tg.setIndex(new THREE.BufferAttribute(T.idx, 1));
      if (T.bs) tg.boundingSphere = new THREE.Sphere(new THREE.Vector3(T.bs[0], T.bs[1], T.bs[2]), T.bs[3]); else tg.computeBoundingSphere();   // worker-computed
      const tm = new THREE.Mesh(tg, this.mats.terrain); tm.receiveShadow = d.lod <= 1; tm.castShadow = d.lod <= (this.q.shadowLod ?? 1) && this.q.shadows > 0; g.add(tm);   // banks / ridges shadow the road
      if (d.road) {
        const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.BufferAttribute(d.road.pos, 3));
        rg.setAttribute('aRU', new THREE.BufferAttribute(d.road.uv, 2)); rg.setAttribute('aSf', new THREE.BufferAttribute(d.road.sf, 2)); rg.setIndex(new THREE.BufferAttribute(d.road.idx, 1));
        for (const [k, a] of [['aLX', d.road.lx]]) if (a) rg.setAttribute(k, new THREE.BufferAttribute(a, 2));   // across-road direction (road shader: berm shadows)
        if (d.road.nor) rg.setAttribute('normal', new THREE.BufferAttribute(d.road.nor, 3)); else rg.computeVertexNormals();
        if (d.road.bs) rg.boundingSphere = new THREE.Sphere(new THREE.Vector3(d.road.bs[0], d.road.bs[1], d.road.bs[2]), d.road.bs[3]); else rg.computeBoundingSphere();
        const rm = new THREE.Mesh(rg, this.mats.road); rm.receiveShadow = true; g.add(rm);
      }
    }
    // vegetation: physics obstacles here, drawing in the shared pool (per-instance LOD)
    if (this.q.texQ === 'lo') joinKinds(d.veg, 'grass2', 'grass3');   // Quest: as many tufts from two scans instead of three, one draw less (it pays for the brush)
    let inst = 0; const obst = [];
    d.veg.forEach((arr, ki) => {
      if (!arr) return; const n = arr.length / IREC; inst += n;
      if (d.lod <= 1) addSolids(obst, KIND[ki], this.lib[KIND[ki]], arr, n, IREC, d.cx * CHUNK, d.cz * CHUNK, i => ({ k, ki, i }));
    });
    this.veg.set(k, d.cx * CHUNK, d.cz * CHUNK, d.veg);
    if (this.felled.size) this.refell(obst);
    // what is drawn for this chunk: c.group (own meshes) or c.slot (a far block slot); c.pend: a near chunk
    // still uploading (the old drawing stays until it is all on the GPU)
    const c = old || { group: null, slot: false, pend: null };
    Object.assign(c, { lod: d.lod, seen: performance.now(), inst });
    this.cancel(c);
    if (far) { this.unshow(k, c, true); this.blockPut(k, d); c.slot = true; }
    else {
      g.userData = { lod: d.lod, inst }; g.matrixAutoUpdate = false; g.updateMatrix(); g.traverse(o => { if (o !== g) { o.matrixAutoUpdate = false; o.updateMatrix(); } });
      // staged while driving; at once while loading, or when the car stands on / next to a chunk that has no near
      // ground drawn yet (after a reset or a restart moved it)
      const pc = this.pcell, urgent = !c.group && pc && Math.abs(d.cx - pc[0]) <= 1 && Math.abs(d.cz - pc[1]) <= 1;
      if (this.streaming && !urgent) this.stage(k, c, g); else this.show(k, c, g);
    }
    this.live.set(k, c); this.liveN.set(this.nkey(d.cx, d.cz), c);
    this.colliders.set(k, obst); this.nearX = 1e9;
    this.stats.instances += inst - (old ? old.inst : 0);
  }
  // put a built near chunk on screen in place of whatever this chunk drew before
  show(k, c, g) { this.unshow(k, c, false); this.scene.add(g); this.onAdd?.(g); c.group = g; }
  unshow(k, c, keepSlot) { if (c.group) { this.dispose(c.group); c.group = null; } if (c.slot && !keepSlot) { this.blockRemove(k); c.slot = false; } }
  drop(k) { const c = this.live.get(k); if (!c) return; this.cancel(c); this.unshow(k, c, false); this.live.delete(k); this.liveN.delete(this.nkey(+k.split(',')[0], +k.split(',')[1])); this.colliders.delete(k); this.veg.remove(k); this.stats.instances -= c.inst; }
  // camera: the view (head in VR) the budget follows; xr: the wider VR cone
  vegUpdate(camera, xr = false, speed = 0) {
    if (this.falling.length) this.fall();
    if (this.cone.speed(speed, xr)) this.veg.dirty = true;   // faster: coarser, shorter sides
    camera.updateMatrixWorld(); if (this.cone.follow(camera, xr)) this.veg.dirty = true;   // the tree bands depend on the view direction
    (this.eye || (this.eye = new THREE.Vector3())).setFromMatrixPosition(camera.matrixWorld);
    this.veg.update(camera); this.stats.vegDrawn = this.veg.stats.drawn;
  }
  dispose(g) { this.scene.remove(g); g.traverse(o => { if (o.isMesh && !o.isInstancedMesh) o.geometry.dispose(); if (o.isInstancedMesh) o.dispose(); }); }
  // ---- far blocks ----------------------------------------------------------------------------------
  blockPut(k, d) {
    const bx = Math.floor(d.cx / BLK), bz = Math.floor(d.cz / BLK), bk = bx + ',' + bz;
    let B = this.blocks.get(bk);
    if (!B) { B = this.blockPool.pop() || this.newBlock(); B.members.clear(); B.free = Array.from({ length: BLK * BLK }, (_, i) => BLK * BLK - 1 - i);
      B.mesh.position.set(bx * BLK * CHUNK, 0, bz * BLK * CHUNK); B.mesh.updateMatrix(); B.mesh.geometry.setDrawRange(0, 0); this.scene.add(B.mesh); this.blocks.set(bk, B); }
    this.blockOf.set(k, B);
    let m = B.members.get(k); if (!m) { m = { slot: B.free.pop() }; B.members.set(k, m); }
    const T = d.terrain, G = B.mesh.geometry, A = G.attributes, nv = T.pos.length / 3, v0 = m.slot * SLOT_V;
    const ox = (d.cx - bx * BLK) * CHUNK, oz = (d.cz - bz * BLK) * CHUNK, P = A.position.array;
    for (let i = 0; i < nv; i++) { P[(v0 + i) * 3] = T.pos[i * 3] + ox; P[(v0 + i) * 3 + 1] = T.pos[i * 3 + 1]; P[(v0 + i) * 3 + 2] = T.pos[i * 3 + 2] + oz; }
    A.normal.array.set(T.nor, v0 * 3); A.aAux.array.set(T.aux, v0 * 3); A.aMat.data.array.set(T.mat, v0 * 8);
    for (const [a, sz] of [[A.position, 3], [A.normal, 3], [A.aAux, 3], [A.aMat.data, 8]]) { a.addUpdateRange(v0 * sz, nv * sz); a.needsUpdate = true; }
    m.idx = T.idx; m.bs = T.bs ? [T.bs[0] + ox, T.bs[1], T.bs[2] + oz, T.bs[3]] : [ox + CHUNK / 2, 0, oz + CHUNK / 2, CHUNK];
    this.blockIndex(B);
  }
  blockRemove(k) {
    const B = this.blockOf.get(k); if (!B) return; this.blockOf.delete(k);
    const m = B.members.get(k); if (m) { B.members.delete(k); B.free.push(m.slot); }
    if (B.members.size) { this.blockIndex(B); return; }
    for (const [bk, x] of this.blocks) if (x === B) this.blocks.delete(bk);
    this.scene.remove(B.mesh); this.blockPool.push(B);   // GPU buffers kept for the next block
  }
  // compact index of the members (each slot's triangles, offset to the slot), bounds from the members' spheres
  blockIndex(B) {
    const I = B.mesh.geometry.index, a = I.array; let n = 0;
    const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const m of B.members.values()) { const v0 = m.slot * SLOT_V, x = m.idx; for (let i = 0; i < x.length; i++) a[n + i] = x[i] + v0; n += x.length;
      for (let j = 0; j < 3; j++) { lo[j] = Math.min(lo[j], m.bs[j] - m.bs[3]); hi[j] = Math.max(hi[j], m.bs[j] + m.bs[3]); } }
    I.clearUpdateRanges(); I.addUpdateRange(0, n); I.needsUpdate = true; B.mesh.geometry.setDrawRange(0, n);
    const bs = B.mesh.geometry.boundingSphere; bs.center.set((lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, (lo[2] + hi[2]) / 2); bs.radius = Math.hypot(hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]) / 2;
  }
  newBlock() {
    const N = BLK * BLK * SLOT_V, g = new THREE.BufferGeometry(), dyn = a => a.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', dyn(new THREE.BufferAttribute(new Float32Array(N * 3), 3))); g.setAttribute('normal', dyn(new THREE.BufferAttribute(new Float32Array(N * 3), 3)));
    const ib = dyn(new THREE.InterleavedBuffer(new Uint8Array(N * 8), 8));
    g.setAttribute('aMat', new THREE.InterleavedBufferAttribute(ib, 4, 0, true)); g.setAttribute('aMat2', new THREE.InterleavedBufferAttribute(ib, 4, 4, true));
    g.setAttribute('aAux', dyn(new THREE.BufferAttribute(new Float32Array(N * 3), 3))); g.setIndex(dyn(new THREE.BufferAttribute(new Uint16Array(BLK * BLK * SLOT_I), 1)));
    g.boundingSphere = new THREE.Sphere();
    const mesh = new THREE.Mesh(g, this.mats.terrain); mesh.name = 'terrain-block'; mesh.receiveShadow = mesh.castShadow = false; mesh.matrixAutoUpdate = false;
    this.stats.blocks = (this.stats.blocks || 0) + 1;
    return { mesh, members: new Map(), free: [] };
  }
  // ---- staged first upload of near chunks --------------------------------------------------------------
  stage(k, c, g) {
    const attrs = [];   // [attribute or index, bytes], index with its mesh's attributes in the same step
    g.traverse(o => { if (!o.isMesh) return; const G = o.geometry, seen = new Set();
      if (G.index) attrs.push([G.index, G.index.array.byteLength, true]);
      for (const a of Object.values(G.attributes)) { const x = a.isInterleavedBufferAttribute ? a.data : a; if (seen.has(x)) continue; seen.add(x); attrs.push([a, x.array.byteLength, false]); } });
    const steps = []; let cur = null;
    for (const [a, b, isIdx] of attrs) { if (!cur || (cur.bytes + b > STAGE_BYTES && cur.bytes) || (isIdx && cur.index)) steps.push(cur = { bytes: 0, attrs: [], index: null }); cur.bytes += b; if (isIdx) cur.index = a; else cur.attrs.push(a); }
    c.pend = { k, g, steps, i: 0, all: attrs };
    this.stageQ.push(c);
  }
  cancel(c) {
    const P = c.pend; if (!P) return; c.pend = null;
    const qi = this.stageQ.indexOf(c); if (qi >= 0) this.stageQ.splice(qi, 1);
    // free what already went to the GPU: three releases a geometry's buffers when a geometry it has drawn is
    // disposed, so hand them to a throwaway geometry on the uploader and dispose that
    if (P.i > 0 || (this.upl && this.upl.geometry === P.ug)) { const u = P.ug || new THREE.BufferGeometry(); let n = 0;
      for (const [a, , isIdx] of P.all) { if (isIdx) { if (!u.index) u.setIndex(a); } else u.setAttribute('x' + n++, a); }
      this.uplDrop(u); }
    P.g.traverse(o => { if (o.isMesh) o.geometry.dispose(); });
  }
  finish(c) {
    const P = c.pend, u = P.ug;
    if (u) { for (const n of Object.keys(u.attributes)) u.deleteAttribute(n); u.setIndex(null); this.uplDrop(u); }   // drop the carrier only, not the buffers
    this.stageQ.splice(this.stageQ.indexOf(c), 1); c.pend = null; this.show(P.k, c, P.g);
  }
  uplDrop(u) { if (this.upl.geometry === u) this.upl.geometry = this.uplIdle; u.dispose(); }
  stageStep() {
    if (!this.upl) {
      this.uplIdle = new THREE.BufferGeometry();
      this.upl = new THREE.Mesh(this.uplIdle, this.mats.terrain); this.upl.frustumCulled = false; this.upl.visible = false; this.upl.name = 'chunk-uploader';
      this.upl.receiveShadow = this.upl.castShadow = false; this.upl.onBeforeRender = () => { this.uplSeen = true; }; this.scene.add(this.upl);
    }
    const c = this.stageQ[0]; if (!c) { this.upl.visible = false; return; }
    const P = c.pend;
    if (P.ug && this.upl.geometry === P.ug) {   // the renderer took the last step?
      // the scene is not being drawn (loading screens, headset loading panel): put everything up at once
      if (!this.uplSeen) { if (++this.uplWait > 8) { this.uplWait = 0; while (this.stageQ.length) this.finish(this.stageQ[0]); } return; }
      P.i++;
    }
    this.uplWait = 0;
    if (P.i >= P.steps.length) { this.finish(c); this.stageStep(); return; }   // all of it is on the GPU: swap it in
    const st = P.steps[P.i], u = P.ug || (P.ug = new THREE.BufferGeometry());
    for (const n of Object.keys(u.attributes)) u.deleteAttribute(n);
    st.attrs.forEach((a, j) => u.setAttribute('a' + j, a)); u.setIndex(st.index); u.setDrawRange(0, 0);
    this.upl.geometry = u; this.upl.visible = true; this.uplSeen = false;
  }
  // Obstacles within 12 m of (x,z), for the vehicle's collision pass. The 3 x 3 chunks around hold thousands, so the ones
  // within 40 m are kept and sorted out again only every 24 m (or when a chunk arrives).
  obstacles(x, z, out) {
    if (Math.abs(x - this.nearX) > 24 || Math.abs(z - this.nearZ) > 24) {
      this.near.length = 0; this.nearX = x; this.nearZ = z; const cx = Math.floor(x / CHUNK), cz = Math.floor(z / CHUNK);
      for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const l = this.colliders.get(this.key(cx + a, cz + b)); if (l) for (const o of l) if (Math.abs(o.x - x) < 40 && Math.abs(o.z - z) < 40) this.near.push(o); }
    }
    out.length = 0; const N = this.near;
    for (let i = 0; i < N.length; i++) { const o = N[i]; if (Math.abs(o.x - x) < 12 && Math.abs(o.z - z) < 12) out.push(o); }
    return out;
  }
  // A thin stem or a bush gave way under the car (Vehicle.pushStem): it falls along (dx, dz) and stays down, also when its
  // chunk is rebuilt at another LOD, until the stage restarts (unfell).
  fell(o, dx, dz) {
    const e = { o, dx, dz, a: 0.25, end: o.bush ? 1.15 : 1.42, w: 1.5 }; this.felled.set(posKey(o.x, o.z), e); this.falling.push(e);
  }
  refell(obst) { for (const o of obst) { const e = o.fell && this.felled.get(posKey(o.x, o.z)); if (e) { o.broken = true; e.o = o; this.veg.lean(o.fell, e.dx, e.dz, e.a); } } }
  fall() {   // per frame
    const now = performance.now(), dt = Math.min(0.05, (now - this.fallT) / 1000); this.fallT = now; let n = 0;
    for (const e of this.falling) { e.w += 9 * dt; e.a = Math.min(e.end, e.a + e.w * dt); this.veg.lean(e.o.fell, e.dx, e.dz, e.a); if (e.a < e.end) this.falling[n++] = e; else this.veg.ver++; }   // down: its cached shadow follows (look.js CasterSets)
    this.falling.length = n;
  }
  unfell() { for (const e of this.felled.values()) { e.o.broken = false; e.o.E = e.o.E0; this.veg.lean(e.o.fell, 0, 0, 0); } if (this.felled.size) this.veg.ver++; this.felled.clear(); this.falling.length = 0; }
}
