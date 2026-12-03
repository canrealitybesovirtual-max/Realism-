# Zombie Complex: a photoreal bunker on PC and Quest, without fps or hitches

Brainstorm and roadmap, December 2026. It builds on what exists. Every item has a frame cost and a hitch risk, and is
ranked by how much "it's a photo" it buys per millisecond. Targets:

- **Quest 3S:** 72 Hz, 13.8 ms per frame. Both eyes are drawn, so a draw counts about twice. The GPU is a mobile tiler,
  so full-screen passes and overdraw are what hurt.
- **PC:** 60–144 Hz. A mid-range card has room for a post chain and real-time shadows. The same scene and data are used,
  with more turned on.

## 1. What we already have (the base to build on)

| Area | What exists | Why it matters for realism |
|---|---|---|
| Layout | 1:1 trace of the real Diefenbunker plans (levels.mjs), real heights, stairs, columns with drop capitals | Proportions are right: the biggest single "real" cue |
| Streaming | Cells built one door ahead, dropped two doors back; portal culling with screen-rect narrowing | Only the visible part of the bunker exists on the GPU |
| Seen-only drawing | Props, doors, extinguishers, stair doors drawn only if inside a portal's screen rect; small items culled by size | Detail can rise without raising the cost of a view |
| Texture streaming | Prop textures load half-size when their room is one door away, full-size within reach, freed 12 s after you leave | Deep detail where you look, low memory elsewhere |
| Light | Baked lightmaps at 10 cm with one bounce, AO, a blackout set, baked light on props and doors; torch is the only real-time light | Correct soft shadowing and colour bleed at zero runtime cost |
| Surfaces | Photo-scanned finishes (texture array), sharp triplanar, edge rounding in the shader, worn paint, wetness / puddles / damp stains / tide lines | Materials read as materials, not colours |
| Water | Flooded basement: fresnel, ripples from footsteps, caustics in the torch cone | The scene that sells "real" in VR |
| Props | ~110 photoscanned kinds (Poly Haven + user GLBs), LODs, baked light | Clutter at the density of a real stores room |

## 2. Principles that keep the fps and kill hitches

1. **Bake everything that does not move.** Light, AO, bounce, wetness masks and dirt all go into maps. The runtime only
   adds what you cause: the torch, the blackout, ripples, doors.
2. **Spend detail only where the eye is.** The portal rect, the distance and the screen size choose what is drawn, the
   LOD and the texture resolution. Nothing off-screen costs anything.
3. **No first-time work in a frame.** Every shader is compiled while loading, under a screen. Every texture upload is
   spread out, one kind per frame (done for props; doors and finishes to follow). Every geometry build is time-sliced,
   as the cells already are.
4. **One draw per material per kind.** Instancing, packed visible-first, so the draw count grows with kinds, not items.
5. **Fixed budgets, measured.** Each view reports draws, triangles and textures. Set the limits: Quest 120 draws, 400k
   triangles, 250 MB of textures. Fail a test when a view goes over.
6. **Scale by platform with switches, not by different content.** Quest uses half textures, fewer post passes, the same
   bake. PC turns things on, never on in place of the bake.

## 3. Ideas, ranked (look gained per ms)

### Tier A: big look, almost free (do first)
- **KTX2 / Basis texture compression** for props and finishes. About 4–6× less GPU memory and faster uploads. This lets
  the Quest use full-size textures everywhere and removes upload hitches. One offline tool pass, plus the vendored
  basis transcoder.
- **Lightmap directionality** (a dominant light direction or L1 spherical harmonics per texel). Normal maps then respond
  to the baked light: bumps on concrete, cracks and board marks come alive. A few shader instructions, about 2 MB
  more per level.
- **Specular occlusion and baked reflection probes**, one cube per room, captured at bake time (box-projected). Wet
  floors, metal and glass reflect the actual room instead of nothing. This is the largest missing cue today: metal reads
  flat. Small cubes (64 px on Quest, 128 on PC), and only the room you are in is bound.
- **Contact shadows under props** baked into the floor lightmap (the bake already samples props). Nothing will float.
- **Dust and grime decals** by rule: under drips, along cove bases, around door handles, under shelves, wheel tracks
  past doors. One atlas, one instanced draw per cell. Grunge in the right places is what photos have and games lack.
- **Colour grading per area** (a 3D lookup table): fluorescent green-white upstairs, sodium-warm machinery, the cold
  basement. One texture fetch at the end of the frame.

### Tier B: strong look, small cost
- **Torch volumetrics on the cheap.** One additive cone mesh with a noise texture: light beams in the dust, brighter
  in the damp basement. Fits PC and Quest; a single draw.
- **Floating dust motes** near the torch beam only (GPU points, ~200). Strong depth cue in VR.
- **Parallax occlusion on the floor and walls** only within 3 m (PC; a cheaper parallax on Quest). Tile grooves,
  board-formed concrete and cracks get real depth when you look down.
- **Detail textures within reach.** A second, very fine tiling normal and roughness map (pores, scratches, paint orange
  peel) faded in under 1.5 m. Where you look closely, there is more detail.
- **Wet materials that react.** Drips from ceiling stains (small particles) and tiny splash decals where they land,
  in the basement and leak areas. Animated wetness spreading on the flooded level.
- **Spatial audio as realism.** The bunker's real acoustics (concrete reverb per room size, muffled through doors,
  hum of the generators, water drips, fluorescent buzz that dies in a blackout). Sound sells the photo more than
  pixels do. Use convolution reverb per room type and occlusion from the portal graph we already have.

### Tier C: PC-only extras (off on Quest)
- Real-time **torch shadows on everything** within the cone, at a higher shadow resolution.
- **Screen-space reflections** on wet floors, with a probe fallback.
- **Ground-truth AO (GTAO) blended over the baked AO** for moving things (doors, props you open).
- **TAA with sharpening** for stable thin rails and grates (MSAA on Quest instead).
- **Film-camera finish**: very light grain, slight chromatic edge, real exposure adaptation when the torch hits a wall.

### Tier D: later, if the budget holds
- Mesh "nanite-like" detail is not available in WebGL. Instead: more aggressive LOD chains (3 levels) and impostors for
  far clutter (racks of boxes become one card past 12 m).
- Baked **light probes for characters** (a grid of SH probes), so zombies sit in the room's light and darken in a
  blackout like the props.

## 4. Gameplay that makes the look work (theory)

The trick of every photoreal game is to control **light, distance and pace**. A survival game in a Cold War bunker can
choose those on purpose:

- **Torch-first exploration.** The power is unstable. The blackout system already flips the bunker to emergency
  light. Make blackouts a mechanic: the generators on 100 Level need fuel (the jerrycans and drums are already there),
  and when they run dry, the bunker goes to battery lamps and then dark. In the dark the torch cone is the only real-time
  light, which is the cheapest and most cinematic lighting there is. What you see is small, close and fully detailed.
- **Slow, close movement.** Walking pace, crouching under pipes, opening every door by hand, wading in the basement.
  Close views are where photoscans and parallax shine; fast movement would show the seams.
- **Search, don't shoot (yet).** Loot crates and lockers (already openable), read stencils and room numbers, find the
  breaker, the bolt cutters, the codes (the marks in levels.mjs). Players look at surfaces instead of at a horizon, and
  everything near is at full texture resolution.
- **Doors as tension and as culling.** Shut doors cut sight and sound and keep views small: good for fps, and for
  fear. A zombie heard through a closed fire door (muffled audio from the portal graph) is scarier than one seen at 30 m.
- **Few enemies, very detailed.** Two or three zombies at a time, at full detail, lit by the probe grid, animated well.
  A crowd would force cheap characters. Corridors and doorways set where they appear.
- **The flooded basement as a set piece.** Water slows you, ripples show where things move, caustics dance in the
  torch. Hide the bolt cutters there (already marked).
- **Day / night by the clock on the wall.** Not sun, but shifts: fluorescent "day" with the generators on, red battery
  "night". Two baked light sets already exist, so this is free.
- **Signs of people.** Desks with clipboards, thermoses, cigarette packs, beds, crutches in the morgue: the clutter
  already placed tells a story without cutscenes, and story clutter is close-up detail.

## 5. Order of work

Done (Dec 2026): KTX2 prop textures, room reflection probes, directional lightmaps, AO grime and ledge dust, colour grade per area, torch beam and dust, detail normals, drips, synthesized audio with door muffling, and the PC tier: torch shadows, planar floor reflections and supersampling. Still to do: KTX2 for the finish arrays and door / kit textures, SSR, GTAO, TAA, generator fuel as gameplay, animated zombies with probe light.


1. KTX2 textures (Quest memory, upload hitches) and spread texture uploads to doors and finishes. Make the upload queue
   (done for props) the rule for every texture.
2. Baked reflection probes per room, and directional lightmaps (a rebake of 100 Level and the basement).
3. Grime decals by rule and contact shadows; colour grading per area.
4. Torch beam volume and dust; detail normals within reach; audio pass (room reverb, door occlusion, drips, hum).
5. Generator fuel and blackout as gameplay; lock and loot loop; the first animated zombie with probe lighting.
6. PC tier: torch shadows on everything, SSR, GTAO, TAA.
7. Replica pass on 200 / 300 / 400 Levels (same pipeline as 100 Level and the basement).

Every step has a test in test.mjs: views over budget fail, shaders compiled after start fail, a frame over 20 ms
during a 60 s scripted walk fails (desktop and the IWER headset emulator).

## Performance techniques for more detail (research, Dec 2026)
What already runs: per-cell portal culling + seen-only props, instanced props with near / far LODs, KTX2 (Basis) textures with streaming, baked light, probes captured once per room. Next, in order of payoff for adding detail:
1. **BatchedMesh + BVH for props** (three.js example `webgl_batch_lod_bvh`, `@three.ez/batched-mesh-extensions`): one draw for all prop kinds sharing a material atlas, per-instance LOD and BVH frustum culling. Cuts the ~100 instanced draws a room to a handful; needs props packed into texture arrays (same trick as the level finishes).
2. **Texture arrays / atlases for props**: KTX2 array per size class so BatchedMesh can draw many kinds with one material.
3. **Fewer real-time lights, more baked**: torch is the only real-time light; keep it that way (fixtures already halved by use, Dec 2026). Small lights fake via emissive + bake.
4. **Meshlet / cluster LOD (Nanite-style)**: `three-virtual-geometry` (WebGPU, three r180+, meshoptimizer clusters, GPU culling). Not for WebXR on Quest yet (WebGPU in XR is not there); keep as the PC path when we move to WebGPURenderer.
5. **GPU occlusion queries**: only in three's WebGPURenderer today; our portal system already gives most of it (Meta's guide recommends portals for exactly this).
6. **Quest specifics (Meta WebXR perf guide)**: find CPU- vs GPU-bound first (render nothing and compare), one change at a time, measure on the headset (OVR Metrics Tool, chrome://inspect trace); multiview, fixed foveation (~medium), KTX2, 72 Hz default.
7. **Detail without triangles**: parallax / detail normals, decals (instanced quads, one atlas), baked AO + directional lightmaps (done), impostors for far clutter.
Sources: threejs.org/examples/webgl_batch_lod_bvh.html, github.com/agargaro/batched-mesh-extensions, developers.meta.com/horizon/documentation/web/webxr-perf-bp/, developers.meta.com/horizon/documentation/web/webxr-perf-workflow/, unpkg.com/three-virtual-geometry, github.com/Scthe/nanite-webgpu.
