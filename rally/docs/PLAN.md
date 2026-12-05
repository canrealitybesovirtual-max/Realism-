# Rally VR: plan (v2, restarted Dec 4)

Branch `rally-sim`, everything under `rally/`. Open `rally/index.html` through a local server.

## What the owner asked for (whole conversation)
- Photorealistic, enormous procedural rally stages in Three.js + WebXR; Quest 3 standalone and PC VR.
- Deterministic stages from a seed; one seed reshaped by modifiers (road type, downhill / uphill,
  terrain height from flat to alpine, jumps, turn sharpness, randomness, weather, trees) and approved
  by the owner (docs/SEEDS.md).
- Real scanned / photographic assets and PBR, the best legally usable ones, researched broadly.
- Extreme light and shadow, no flat or poor depth anywhere, every three.js technique that helps,
  and still good performance (docs/VISUALS.md is the standard every change is checked against).
- Real rally physics per surface; damage; multiplayer from the seed; co-driver.
- A rigged / detailed car interior for VR and a matching realistic exterior.
- Work in a focused order, nothing missed; agents in parallel, fast.

## Kept from the first pass (sound, tested)
- Deterministic core: hashed PRNG streams, noise, world config + `GEN_VERSION`, seed modifiers.
- Road generator (pacenote segments, clothoids, hairpins, grade limits, jumps), terrain carving.
- Chunk streaming in Web Workers with LOD rings, cache, predictive focus, horizon terrain.
- Vehicle dynamics (raycast suspension, Pacejka per surface, drivetrain), pacenotes, net, audio.
- Photogrammetry road surfaces baked from the owner's scans (gravel, mud, with real height).

## Rebuilt (the first pass looked fake)
| Area | Why it read fake | Correct approach |
|---|---|---|
| Trees | generated geometry + keyed needle cards, flat colour, no self-shadow | real game-ready conifer assets (alpha branch cards, real bark), LOD chain, octahedral impostors with normal + depth baked from the real model, crown AO, translucency, shadows |
| Grass / ground cover | vertex-coloured blades | scanned grass / fern / debris clumps, dense near-field instancing with wind, colour from the ground under it |
| Shadows | CSM lights created but no visible shadow | fix and verify: car, trees and banks shadow the road; soft contact shadows |
| Light | flat ambient, washed out | physically balanced sun : sky ratio, AgX, height fog + aerial perspective, GTAO on PC, specular on wet / polished surfaces |
| Car | procedural box body | Skoda Fabia R5 exterior (CC-BY) + detailed cockpit (rally_car, CC-BY-NC: dev only until a commercial interior is found) |

## Ordered pipeline (each step: implement, screenshot-verify against real photos, then next)
| # | Step | State |
|---|---|---|
| 1 | Asset research: realistic trees, grass, ground cover, rocks; licences; contact sheets | done (Dec 5): CC0 sources fetched to assets-src (PH pine/fir/saplings, Blendkit scans, PH grass/weeds/shrubs/rocks, ambientCG cards); best game-ready conifers (LOLIPOP, Sketchfab CC-BY) need the owner's download |
| 2 | Lighting fix: working cascaded shadows, sun / sky balance, fog, tone mapping, post | done: texel-snapped cascades, physical sky, AgX, height fog; billboard shadows fixed (shadowSide); shadows show on PC and Quest |
| 3 | Vegetation rebuild: asset pipeline (LODs, impostors), runtime, placement density | partial: owner says trees and grass still read fake (Dec 5); rebuild from the new sources pending. First pass (Dec 4): real PH trees with needle cards baked from the real geometry, octahedral impostors, blade-photo grass, per-instance LOD pool |
| 4 | Ground realism: terrain texturing (stochastic tiling, scans), shoulders, ditches, debris | done on the bench (tools/groundtest.html) and in game, all biomes; Quest frame time on device open |
| 5 | Car: GLB exterior + cockpit, wheels / steering / suspension sync, LODs, eye point | done in the car viewer + game (tools/build_cars.mjs, tools/carview.html); headset check open |
| 6 | Realism review: judges compare screenshots with real rally photos; fix list; repeat | round 1 done (fast review + fixes: road colour/scale, verges graded, snow on trees, car dirt, cockpit AO); round 2 needs the clustered placement + LOLIPOP trees |
| 7 | Physics validation: autopilot full-stage runs per surface / drivetrain, tuning | done (tools/tests/physics.mjs); road self-crossings fixed (backtracking, rally-gen-3: 0 of 300 stages cross) |
| 8 | VR: wheel grab, seated recentre, comfort, haptics, world-space HUD, frame rate | done, Node + IWER emulator tested (NEXT.md item 2); real-headset test open |
| 9 | Multiplayer: host-authoritative countdown and results, ghosts, co-driver | done, headless-tested (NEXT.md item 3); real-device test open |
| 10 | Weather / biome pass: each biome and weather screenshot-checked | not started |
| 11 | Performance: Quest budget (tris, draws, texture memory), profiling overlay numbers | partial: ?prof overlay exists; no Quest measurement |
| 12 | Credits screen (CC-BY), approved-seed list, determinism test, autorun stage test | done (src/ui/, tools/tests/determinism.mjs, autorun.cjs; pause / settings too; VR pause open) |

## Decisions
- D-1 One page, ES modules, no build step.
- D-2 Assets: CC0 first, CC-BY with credits; CC-BY-NC only for development, flagged.
- D-3 Dedicated vehicle model on the analytic ground (no general physics engine for the car).
- D-4 (replaced) Trees are real assets now, not generated geometry.
- D-5 Every generated thing derives from hash(seed, stream, cell), never creation order.
