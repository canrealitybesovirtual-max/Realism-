# Rally VR: build list

One item at a time. Each is committed on its own, with what was checked.

| # | Item | State |
|---|------|-------|
| 0 | Inspect: empty branch `rally-sim`; reuse vendored three.js r170 (from cqc/vendor) and PeerJS. Rapier left out (see D-3). | done |
| 1 | Asset research + inventory (docs/ASSETS.md) + fetch script (tools/fetch_assets.mjs) | |
| 2 | Asset pipeline: resize / WebP textures, KTX2 when `toktx` exists (tools/build_assets.mjs) | |
| 3 | Deterministic core: hashed PRNG streams, noise, world config + generator version | |
| 4 | Road generator: spline stage, corner sequences, hairpins, elevation, camber, width, surfaces | |
| 5 | Terrain generator: heightfield, erosion-like ridges, road carve, ditches, shoulders | |
| 6 | Chunking + streaming in a Web Worker, predictive preload, LOD rings | |
| 7 | Materials: layered terrain (grass / soil / moss / rock / gravel), road shader (stones, ruts, tyre marks, puddles) | |
| 8 | Vegetation: scanned bark + needle cards on generated pine geometry, impostors, rocks, logs, ferns, grass; instanced per chunk | |
| 9 | Vehicle dynamics: raycast suspension, Pacejka tyres, slip, drivetrain, diff, handbrake, surfaces | |
| 10 | Car model + cockpit camera, controls (keyboard, pad, VR controllers) | |
| 11 | Environmental physics: tree / rock / bank collisions, damage, dust / gravel / mud particles, tyre tracks, surface sound | |
| 12 | Weather + biomes: forest, snow, mountain, desert, mud, wet asphalt; rain, snow, fog; grip follows | |
| 13 | WebXR: seated cockpit, foveation, framebuffer scale, Quest / PC profiles | |
| 14 | Multiplayer: seed + config sync, ghosts of other cars, host-authoritative race state | |
| 15 | Profiler overlay (FPS, ms, draws, tris, chunks, instances, memory, physics ms, gen ms, net) | |
| 16 | Validation pass: determinism test, headless perf numbers, autorun drive | |

## Decisions
- D-1 One page (`rally/index.html`), ES modules under `rally/src/`, no build step (matches the rest of the repo).
- D-2 Assets are CC0 only (Poly Haven, ambientCG): no attribution risk, commercial use fine.
- D-3 No general physics engine for the car: a dedicated vehicle model raycasts an analytic ground function (terrain + road), which is exact, deterministic and cheaper than a Rapier heightfield. Obstacles are circles / boxes per chunk.
- D-4 The scanned fir tree from Poly Haven is 7.8 M triangles: unusable at runtime and needle cards do not survive mesh simplification. Trees are generated geometry (trunk, branch whorls, needle cards) wearing the scan's own bark and twig textures. Distant trees are baked impostor cards.
- D-5 Everything procedural derives from `hash(seed, stream, cell)`, never from creation order, so adding a feature never moves existing ones.
