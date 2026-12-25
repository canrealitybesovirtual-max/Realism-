# Stage seeds and modifiers

A stage is fully defined by its **stage code**; every client rebuilds the identical stage from it
(nothing else is sent over the network). Shown in the menu under "Seed modifiers".

`seed:biome:weather:km:road:trend:relief:jumps:sharpness:twist:trees:width:version`
e.g. `1977:forest:clear:12:biome:0:1:0.3:0.5:0.5:1:1:rally-gen-6`

| Part | Values | What it does |
|---|---|---|
| seed | any text or number | Picks the route, land shape, tree / rock placement. Same seed = same layout. |
| biome | forest, snow, mountain, desert, mud, tarmac, interstate | Ground textures, tree density, default road surface, sky / IBL. |
| weather | clear, overcast, rain, fog, snow | Wet roads (grip, puddles), rain / snow particles, fog. Changes no geometry. |
| km | 2 to 30 | Stage length. |
| road | biome, gravel, asphalt, mud, snow, sand, mixed | Road surface override. `mixed` switches gravel / asphalt / mud along the stage. |
| trend | -1 to 1 | Downhill (-1) to uphill (+1): the whole land tilts along the stage (about 6 % average at 1). |
| relief | 0 to 3 | Terrain height. 0 = completely flat, 1 = normal, 3 = alpine. |
| jumps | 0 to 1 | Crests and yumps, placed only on straights so you land straight. 1 = big jumps. |
| sharpness | 0 to 1 | Corner radii (0 open and fast, 1 tight) and how often hairpins come. |
| twist | -1 to 1 | The **Corners** slider (Straight … Twisty). -1 dead straight in plan view (no corners at all; crests, dips, jumps and grade still come from their own modifiers), -0.75 long straights with fast kinks only, -0.5 long straights, kinks and the odd gentle corner, 0 long straights between real corners, 1 corner after corner. |
| trees | 0 to 2 | Forest density multiplier (trees and the canopy shade baked into the ground under them; no effect in the desert). |
| width | 0.7 to 1.4 | Road width multiplier. |

## How the knobs keep a seed's character
Each modifier only rescales what the seed already decided: the same random numbers are drawn in the
same order, then scaled. So `1977` with sharpness 0.2 and 0.8 has its corners in the same places,
just tighter; relief 0 vs 2 is the same hills flattened or exaggerated.

## Approval workflow
1. Pick a seed and modifiers in the menu (or URL: `?seed=1977&biome=forest&jumps=0.6&relief=1.5`).
2. Drive it or preview spots with `?auto&at=<metres>` (starts the car that far along the stage).
3. Approved stages: add the stage code to `APPROVED` in `src/gen/world.js` (a string, or
   `{ code, name }`). The menu lists them under "Approved stages"; clicking one loads it into the controls
   (codes made with another `GEN_VERSION` are shown greyed out).
4. Changing the generator bumps `GEN_VERSION`; old codes then refuse to load in multiplayer
   instead of silently building a different stage.

## Generator versions
- rally-gen-4: forest round 2 (tree field with stands / clearings / age mix / lean, edge regrowth, floor
  decals, tree shade in the ground AO). Roads and terrain heights are unchanged from rally-gen-3; the
  vegetation and the baked canopy shade differ.
- rally-gen-5: LOLIPOP spruce / birch models and birch patches on the gen-4 tree field (plus forest-edge
  regrowth scaled by the forest mask, no floor decals in the desert).
- rally-gen-6: the trees modifier above 1 now scales the tree count. The tree field holds at most one tree per
  cell, and dense stands already fill every 4 m cell at trees 1, so trees 2 added almost nothing in dense forest.
  Above 1 the cell shrinks to 4 m / sqrt(trees) with the same per-cell chance (trees 2: 2.8 m cells, ~2x the
  trees; seed 1977 forest, 36 chunks: 16.9k -> 33.6k, was 23.5k). The horizon canopy uses the same cap. At
  trees <= 1 every tree is where gen-5 put it; roads and terrain are unchanged.

## Straight stages (twist below 0)
The straight half of the Corners slider was added under the old minimum, so every stage with twist 0 to 1
is unchanged (still `rally-gen-6`). Below 0 the generator draws exactly the same pacenote segments, then
scales every bend by `(1 + twist)^1.5` (smaller angle, wider radius: corners become fast kinks, then
nothing) and makes hairpins rarer; straights also get longer vertical curves (box smoothing of the land
profile 60 m -> up to 140 m each side), so a straight over hills cuts through crests and runs on embankments
across dips (terrain.js carves the cut / fill banks as before). The stage still never crosses itself and
runs along the seed's stage direction (12 km straight = 12 km from the start; the 30 km maximum stays well
inside the terrain and spatial-index range). Pacenotes: gaps over 300 m are called as "400 straight"
(rounded to 50 m, 100 m above 1 km), a small crest on a straight is "flat over crest", and on long straights
the co-driver says "flat out, 750 straight" about every 800 m so he never goes quiet. The Stage step shows
"Straight · longest" (share of the stage with no bend tighter than 400 m radius, and the longest straight).
Corner sharpness has nothing to act on at twist -1.

## Determinism rules (for anyone editing generation)
- Never `Math.random()` in `src/gen/`. Use `rand(seed, STREAM.X, ...)` / `rngAt(...)`.
- New features get their own stream (or a new key index) so existing placement does not move.
- A cell's content depends only on (seed, stream, cell coordinates), never on generation order.
- Check with `node tools/tests/determinism.mjs [--code <stage code>]` (Node, ~5 s): same code -> identical
  road and chunk (terrain, road ribbon, vegetation) hashes, built in two orders; another seed differs;
  each modifier changes only what the table above says; no `Math.random` during generation.
