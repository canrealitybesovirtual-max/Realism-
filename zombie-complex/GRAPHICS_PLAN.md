# Zombie Complex graphics mission and master plan

## Mission (the user's standing brief, Dec 2026)
Maximum photorealism with stable 72-90 FPS on standalone Meta Quest 3. Improve the existing three.js engine (vendored
`../cqc/vendor/three`, r170 with the CQC multiview patch), never rebuild it: keep maps, rooms, sizes, props, colours,
gameplay, physics, collisions and interactions. No needless dependencies or download size. For every technique: check
it fits the engine, judge its visual gain, estimate GPU / CPU / memory cost, implement only if worth it, test in real WebXR
rendering, measure before / after. Prefer baked light over real-time GI, the biggest perceived realism for the lowest cost,
never trade VR stability for an effect. Cheap full-screen post is avoided. Visibility must hold for both eyes.
Areas: PBR materials (albedo / normal / roughness / metal / AO, POM where close-up, triplanar, bevels, procedural wear,
vertex-colour blending, detail normals, anisotropy, atlases / trim sheets, material reuse); lighting (baked GI, lightmaps,
AO, HDR env, prefiltered probes, SH, contact shadows, cheap shadow maps, exposure, light glass); geometry (instancing,
batching, LOD, meshopt, BVH, portal / frustum / occlusion culling, decal atlases); GPU / VR (foveation, multiview, dynamic
resolution, shader variants, memory, overdraw, texture streaming, KTX2, mipmaps, MSAA); image quality (specular and
normal aliasing, filtering, colour management, tone mapping, temporal stability, light particles, fog); an adaptive
graphics manager with hysteresis and Quest 3 / mobile / desktop profiles.

## Audit: what the engine already has
| Area | Status |
|---|---|
| Baked GI + AO lightmaps (one bounce, 10 cm), directional lightmaps, vertex-lit tubes | done (tools/bake_light.mjs) |
| Triplanar finishes, photo scans in texture arrays, procedural wetness / grime / dust / mottle, detail normals < 2.2 m, shader bevels, specular AA | done (zc-look.mjs) |
| Reflection probes (box-projected, PMREM, 4 slots, no recompile), specular occlusion | done (zc-probe.mjs) |
| Instanced props with near / far meshopt LODs, KTX2 (ETC1S) streaming by area and distance | done (zc-props.mjs) |
| Portal culling per cell for cells, props, doors (sphVis), streaming of cells | done (index.html) |
| Colour grade per area, ACES tone mapping, sRGB output | done |
| Torch shadows + planar floor reflection + supersampling | PC only |
| Torch beam haze, dust motes, drips | done (zc-fx.mjs) |
| Foveation, refresh rate, multiview, dynamic resolution in VR | missing / fixed |
| Adaptive quality manager with profiles | missing (only PC supersampling) |
| Quest shader profile (cheaper variants) | missing |
| BatchedMesh props (one draw for many kinds) | missing (needs prop texture arrays) |
| Parallax occlusion mapping | missing (no height maps in the finish set) |
| Decal atlas (stains, cracks, labels) | partial (room numbers, stencils, door labels) |

## Master plan (phases; each one measured before / after with tools/bench.cjs)
1. **Baseline benchmark** (tools/bench.cjs): fixed spots, desktop and Quest-UA, draws / triangles / programs / textures /
   memory / load time / SwiftShader frame time (a proxy for fragment cost). Results in bench/.
2. **Graphics manager** (zc-gfx.mjs): Quest 3 / mobile / desktop profiles; frame-time monitor with hysteresis driving
   render scale (PC pixel ratio, XR framebuffer scale at session start), XR foveation (setFoveation), refresh rate
   (72 / 90 by headroom), probe and mirror refresh, torch shadow size and rate, FX particle counts, prop LOD distances,
   optional shader detail (uniform, no recompile).
3. **Quest shader profile**: a compile-time ZC_LITE variant of the level / prop shaders on the headset (bilinear
   lightmap, single-octave noise, no detail normals and fewer noise layers), the same look within a few %.
4. **Multiview + MSAA in XR**: enable the vendored multiview path behind a flag, verify on Quest, then default on.
5. **Props in BatchedMesh** with prop texture arrays (KTX2) and BVH culling: one draw per material class.
6. **Decal atlas**: stains, cracks, water marks, scuffs as instanced quads from one KTX2 atlas, placed by the baked AO /
   leak field (realism on walls and floors for one draw).
7. **POM on close-up surfaces** (tile floors, raw concrete) from height maps derived offline from the scans, faded out past
   2 m and off on Quest's lowest tier.
8. **Fog / atmosphere**: cheap height + distance haze in the level shader, stronger in the flooded basement.
Later (WebGPU only): cluster LOD (three-virtual-geometry), GPU occlusion queries.

## Status
- Phase 0 (lights by room use, material IDs, research): done Dec 3.
- Phase 1 (bench): tools/bench.cjs; baselines in bench/base-desktop.json, base-quest.json (Quest user agent). Finding: replica
  levels cost ~8x the greybox levels per frame in SwiftShader and the level meshes are ~96 % of it; with the level material
  swapped for a plain MeshStandardMaterial the frame drops ~7x; 8x anisotropy on the triplanar arrays alone is ~35 %.
  SwiftShader is a CPU proxy (texture filtering is expensive there), so the real split must be read on the Quest (OVR Metrics).
- Phase 2 (graphics manager): zc-gfx.mjs, levels 0-4 per profile, hysteresis (down 1.5 s over 112 % budget or 16 % late
  frames, up after 8 s under 80 %, no return to a failed level for 20 s), knobs: pixel ratio (PC), XR framebuffer scale at
  session start, XR foveation (live), probe spacing, mirror, torch shadow size, dust density, prop LOD distance, close-up
  detail (uniform). VR refresh: 72 Hz, 90 Hz after 15 s clean at the top level, back to 72 for 60 s if it fails.
  HUD shows profile / level / Hz. ?gfx= / ?gfxlevel= override. Replaces the PC-only supersampling.
- Phase 3 (Quest shader): ZC_LITE define (bilinear lightmap, one-octave noise, no detail normals) and 4x anisotropy on
  Quest / mobile (?lite=on|off). No change measurable in SwiftShader; real-GPU check pending. Next for the shader: bake the
  static procedural masks (leaks, streaks, rising damp, grime, mottle) into a mask atlas beside the lightmap, which removes
  ~10 noise evaluations per pixel (phase 3b).
- Phase 4 (multiview): ?mv=on opt-in (vendored three with the CQC patch). Needs a Quest check before default.
- Phase 6 (decals / surface detail, part 1): wall water runs are photographed (ambientCG Leaking017A / 016A / 012A, CC0,
  tools/build_streaks.py -> textures/streaks.jpg, 512 px RGB, three patterns): one texture fetch replaces two streak noise
  evaluations; salt bloom follows the photographed run edges. Still to do: crack / stain / scuff decal atlas on instanced quads.
- Phase 8 (atmosphere): FogExp2 haze, 0.011 upstairs, 0.02 in plant rooms, 0.032 in the basement (colder), darker in a
  blackout, eased per area (?fog=off). One term per pixel.
- Phase 3b (mask atlas): done. tools/bake_masks.mjs bakes the static noise fields (mottle, leak patches, puddle edge /
  ceiling damp / wall streak source, grime) per lightmap texel into bake/<key>_m.webp (6 bits per channel, lossless WebP,
  1.3 MB l100 / 1 MB basement; <key>_m.json = pack signature, checked by test.mjs). The level shader reads them with one
  bilinear tap inside the quad's rect (12 noise evaluations fewer per pixel on PC; on Quest the full 3-octave pattern now
  costs one fetch instead of a single-octave one). Vertex-lit surfaces keep the noise. ?masks=off. Rerun after any geometry
  change (takes ~3 s). Measured (SwiftShader): PC 2-5 % faster frames, Quest no change; same look.
- Phase 6 part 2 (decals): done. zc-decals.mjs: generated 4 x 4 atlas (cracks, scuffs, floor stains, grime splats), placed
  per cell from its own wall / floor quads (seeded, inside each face), one multiply-blended mesh per cell riding the cell
  mesh (needs no lighting, right in a blackout and on wet floors), faded by fog. +2-3 draws a view, no measurable time.
  ?decals=off.
- Phase 7 (POM): already in the PC level shader (parallax per triplanar plane, 3.73); off on Quest by design.
- Remaining: 5 BatchedMesh props (draw calls are 70-110, not the bottleneck: skipped until a headset measurement says so), and the on-headset measurement pass (OVR Metrics:
  GPU / CPU split, which knobs the manager should prefer). Draw calls are already low (15-40), so BatchedMesh is behind 3b.
