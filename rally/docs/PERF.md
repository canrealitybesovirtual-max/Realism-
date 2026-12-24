# Performance: what a frame costs, and why

The headset (Quest 3, quality `quest`) is what counts: its core is about 3 x slower than the machine these numbers come
from, every draw of the main pass is made for two eyes, the GPU works in tiles with MSAA 4x, and there is no post pass.
**No real headset was measured.** Times below are SwiftShader and one desktop core: compare them with each other only, and
trust the counts (draws, triangles, bytes) before the times.

## What is paid per frame (forest, `quest`, chase camera, 45 m/s, stage 1977)

| | before (529c88e) | now |
|---|---|---|
| main pass: GL draws / triangles (median) | 136 / 672k | 127 / 670k |
| with shadows and mirrors | 177 / 917k | 169 / 914k |
| main thread, sum of the parts: median / 95 % / 99.5 % | 5.5 / 9.2 / 16.2 ms | 3.8 / 6.9 / 11.8 ms |
| of it three + GL calls | 3.2 / 5.9 / 10.6 | 2.3 / 4.1 / 8.1 |
| of it vegetation | 1.7 / 2.0 / 3.5 | 1.1 / 1.6 / 3.3 |
| of it shadow casters (95 % / 99.5 %) | 0.9 / 2.4 | 0.6 / 1.1 |
| buffers sent to the GPU: median / 95 % | 314 / 574 KB | 278 / 540 KB |
| garbage: median / 95 % | 366 / 938 KB | 239 / 717 KB |
| a chunk in the worker: LOD 0 / 1 / 2 / horizon | 94 / 20 / 9 / 211 ms | 40 / 10 / 5 / 140 ms |

Two runs each, old and new at the same moment, the mean of both; between two runs of the same code the times differ by up to a third.
The GL count leaves out what has nothing to draw; the table below does not.

From the seat (stage metre 420, standing), objects handed to WebGL, those with nothing to draw included:

| pass | before | now |
|---|---|---|
| main pass | 168 draws / 485k triangles | 85 / 472k |
| mirrors (a frame's share) | 49 / 108k | 11 / 72k |
| shadow maps (a frame's share) | 27 / 131k | 28 / 133k |

Main thread, largest first: three's own walk, sort and GL calls 2.3 ms; vegetation 1.1 (occlusion sweep 0.5 of it by budget);
then chunks, fx, audio and caster sets, each 0.1 or less in the median: they come in single frames (95 %: 1.1, 0.3, 0.2, 0.6).

## What was done, and why it is the same picture

- **Nothing that is out of view is handed over** (main.js `scene.onBeforeRender`, dressing.js, chunks.js, people/driver.js). Every
  pass asks with its own frustum: the headset's is the one that holds both eyes, the mirrors have theirs. Shadows are
  drawn from their own caster sets, or from meshes that are there for the shadow map only, so nothing loses its shadow.
  0 pixels differ in 45 views with and without. The scene's matrices are worked out once a frame, not once a pass.
- **Crew**: bones are posed without walking up the scene for each; 40 finger bones that moved no vertex are gone.
- **Order of drawing** (`renderOrder`: car, road, ground and plants, far sheet, sky): opaque and depth-tested, so only the number
  of pixels shaded twice changes (chase: 5.0 -> 3.7 fragments a pixel).
- **Shaders**: no shadow lookups and no sun shading on a side the sun cannot reach (`SUN_SEES`; every term was a product with zero),
  no water block on a dry road, no texture tap read twice.
- **Vegetation** (vegpool.js): the occlusion rays run over one flat window of the density grid, a tree's rays that could not decide are not
  cast, only slots that changed are written and sent. Each ray's answer is the same. The sweep now costs 0.5 ms a frame instead of 1:
  a round takes about as long as before on the headset (estimate: 150 ms, was 170). *When* a tree is looked at does differ, so one that
  stands between the two thresholds (0.8 and 1.1 x the rows that hide it) can be in the other state: a few leaves deep in a
  wood (0.1 - 0.3 % of the picture from the seat). With the pacing taken out it is gone (seat 0.04 %, as old against old). PC has no sweep.
- **Shadow casters**: only the changed part of a set goes to the GPU, less garbage.
- **Workers**: noise gradients kept per cell, the nearest road segment found in quarter cells, no work for shade, rock and slopes that
  come to nothing. 1690 hashes over ten worlds (chunks of all LODs, horizon, roads, height queries) are the old ones, bit for bit.
- **Loading**: pictures decoded off the main thread and sent as they come, the first chunks built while the car loads, shaders compiled
  once. From the click to the third frame 8 - 20 % sooner, the longest stall about half. The screen lifts after the first drawn frame.
  No decoded copy is kept; the files are read again when a lost WebGL context comes back (below).

Checked, old against new in fixed views from the seat, the chase camera and beside the car. Headset profile, forest, tarmac in rain, night and snow: 0 - 0.35 % of the
pixels differ; the old code differs from itself by up to 0.6 % (forest). The view to the right differs by 4 - 7 % (old against old: 6.5 %), the co-driver moves.
PC, desert: all but a drifting cloud of dust and the marks right behind the car is the same (15 %; old against old 18 - 25 %). PC, forest: old against old differs by 8 - 42 %,
the new code is inside that, so it shows little. The garage's cars: 0 pixels. The car's path over 90 s on six surfaces: bit for bit.
All node tests, the mirrors, the crew, the headset emulator, autorun, the finish, three stages of the matrix and the lost context pass.

## Tried and dropped

- `modulepreload` for all 87 modules: the last file is in 0.12 s sooner over a slow line, the page is not ready any sooner.
- Impostors that throw empty pixels away before their detail tap: no gain. All plants before the ground: fewer pixels here, but
  alpha-tested draws first would hurt a tile GPU's early depth.
- Fewer or hardware-compared shadow taps, tighter bounds for the far trees' shadows: would change the shadow's edge, or lose a shadow on a fast head turn.
- Fixed slots for the shadow casters (many small uploads instead of one), pooled arrays for arriving chunks (1.3 ms a chunk, the spikes are garbage collection).
- Other noise table sizes, SIMD in WebAssembly, tree fields shared between a chunk's LODs: 5 - 8 % at most, for much memory or a second build.

Left open: `bonnetPoint` (src/view.js) casts about 135 rays through the whole car while loading (0.35 s here); the point could be stored per car.
Of the 85 objects from the seat 35 are still fully hidden, behind the cabin or the wood, which a frustum cannot know.

## Two traps

The vegetation pool draws every band once, empty, to have its shaders compiled while the stage loads, and counts these draws on one mesh. When the bands
grow, meshes are replaced: the hook must move along (`ensure`), or 60 empty draws an eye stay for the first 600 frames.

A texture whose decoded picture was freed cannot be sent again. When the browser drops the WebGL context (GPU process gone, driver reset)
and gives it back, three sends every texture anew, and a freed one comes out black. So whoever frees a source must note in `files`
(src/render/assets.js) how to read it again; `resend` does that on `webglcontextrestored`, from the browser's cache. After a forced loss all 217
textures hold the bytes they had before (forest in `quest`, mountain in `pc`; also when lost twice, or while loading), and the picture is the one the
old version shows after the same loss. They come in with the 7th to 13th new picture (here, 2 s a frame), so the first ones are bare;
the old version had them in the first. As before, what the GPU itself made while loading stays lost until the stage is loaded again
(ambient light, clouds, far trees), and a second loss while the shaders are being made anew stops the game (three throws).
Forced here, not tried on a headset. `tools/tests/context.cjs` checks it.

## How to measure

From `rally/`, with a static server on PORT:

```
OUT=out PORT=8811 QUALITY=quest SPEEDS=45 FROM=60 TO=1500 node tools/tests/motion.cjs new "biome=forest&weather=clear&tod=afternoon" drive
COMMIT=529c88e ...the same... motion.cjs old ...        # src/ of that commit: run both at the same moment, more than once
COMMIT=529c88e OUT=out PORT=8811 QUALITY=quest W=640 H=360 POS=420 node tools/tests/motion.cjs old "<query>" same
REF=old OUT=out ... node tools/tests/motion.cjs new "<query>" same      # pixel by pixel; run the old code twice to know the noise
```

`drive` prints counts, main-thread time per part and per function, uploads and garbage, and leaves every frame in a JSON file. `same` holds the clock,
the wind and the wheels still; what still moves is the co-driver (3 - 7 % of the view to the right) and single trees.
