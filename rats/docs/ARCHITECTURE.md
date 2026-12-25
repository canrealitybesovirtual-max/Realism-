# Rats: architecture

`docs/BRIEF.md` is the owner's brief and the authority on what the game must do. `app/src/core/types.ts` is the contract between modules.
Source is `rats/app` (Vite + TypeScript + three 0.186). The build goes to `rats/play` and is committed: the site is served as plain files.

## Rules for every module
- Realism first: looks, movement, behaviour, biology. Nothing cartoonish, no fake buttons, no placeholder text, no stubs, no TODOs, no dead code.
- Other modules are reached only through `core/types.ts` interfaces and the bus. If a contract is wrong, change it in types.ts, keep it compiling, and say so in your report.
- `GameState` is plain JSON. Everything saved lives there; everything live (three objects, runtimes) does not.
- Fixed step 1/60 s simulation (`Minds.step`, `World.update`), rendering interpolates `prevPos -> pos`. No allocation per frame or per step in steady state: reuse vectors.
- Randomness in the simulation comes from an `Rng` that is passed in, never `Math.random()` (tests must be repeatable). Cosmetic jitter may use its own seeded Rng.
- Small readable files (aim for under 500 lines), a short comment on why, not what. British or American spelling is fine, plain words in the interface.
- Works on phones (touch, mid-range GPU) and desktop. Never rely on hover.
- Code imports `three` and `three/addons/...` only from npm. No CDN, no network at run time.

## World layout (metres, Y up, +X toward the window, +Z toward the TV wall)
- Room inside: x -2.9 .. 1.75, z -1.95 .. 1.53 (alcove x -3.55..-2.9 for z > 0.55 up to 1.72), ceiling 3.4. Floor y = 0.01. Rug x -1.55..1.08, z -1.11..0.53.
- Window: the whole +X wall, z -1.21..1.49, y 0..2.86; glass plane about x 1.80. Curtains hang at x 1.41..1.67 (`curtain` 24k triangles heavy cloth, `curtain 1` a sheer strip).
- Bed: mattress top y about 0.42-0.52, x -1.16..0.54, z -1.70..0.19, headboard at z -1.74..-1.96, frame to z 0.19.
- Dressing table (desk) top y 0.73, x -2.87..-1.47, z -1.92..-1.42, with a round vanity lamp at (-2.62, 0.93, -1.67). Red stool (-2.17, 0.49, -1.25). Laptop at (-2.2, 0.73, -1.62) facing +Z.
- TV wall z 1.46-1.54; TV shelf x -1.22..0.31, y 0.46..0.66, z 1.24..1.54. Door x 0.55..1.32 at z 1.6.
- Lamps: `Hanging light` pendant over the marble bedside table (0.9, 0.95, -1.48); `roof Light` spots and `Round light` ceiling panel (-0.73, 3.35, -0.2); `Little light` vanity ring; the brass floor lamp at (-2.58, 0, -0.82) between cage table and dressing table, bulb at y 1.35, plugged in behind the cage table (`src/render/floorLamp.ts`, its light baked by `tools/room/floorlamp.py`).
- Cage table: `cage_table.glb` at (-2.54, 0, 0) rot Y 90 deg, top y 0.80, whole length against the open panelled wall (z -0.57..0.57). Cage: `rat_cage.glb` at (-2.54, 0.80, 0) rot Y 90 deg: 1.0 m along world Z, 0.6 along X, 0.4 high. The door faces the room (+X). In code everything about the cage is measured from `CAGE` in `world/kinds.ts`; saves from before it moved (version 1) are moved along by `save/migrate.ts`.

## Modules
| Folder | Exports | Job |
|---|---|---|
| `core/` | types, rng, bus, state (new game) | contracts |
| `sim/` | genetics, lifecycle, care, economy, names, coat | pure rules, no three.js, unit tested |
| `mind/` | `createMinds(deps): Minds` | needs, senses, memory, utility choice, learning, social, body movement along paths |
| `world/` | `createWorld(assets, bus): World` | cage, items, maze, navigation, affordances |
| `rig/` | `loadRatModel()`, `RatView`, `Animator` | rigged rat, levels of detail, coat + fur, procedural animation |
| `render/` | `createStage()` | renderer, room, baked light, day/night, lamps, curtains, dust, post, quality; `contact.ts` is the shade a resting rat leaves on whatever is close to it (a few spheres per rat, worked out per pixel); `exposure.ts` how far the eye opens for what it looks at by lamplight; `finite.ts` keeps values that are not numbers out of everything that glides from frame to frame |
| `player/` | `createPlayer()` | walking, touch, lean-in, hand, interactions |
| `ui/` | `createUi()` | HUD, laptop system, rat panel, training, settings, guidance. `back.ts`: the phone's Back button closes the top layer (it means Escape). `tries.ts`: how far the last tries of a cue went, and which are worth a click |
| `audio/` | `createAudio(bus)` | positional sound from one sprite, ambience, interface cues; `game/footsteps.ts` tells it what bodies do. Check with `tools/soundcheck.mjs` |
| television | `core/channels.ts` (what is on), `core/tv.ts` (the screen), `game/telly.ts` (one film at a time, running by the clock), `render/tv.ts` (picture, name, light into the room) | `state.room.tv` is all a save knows; sound goes from the film through `audio.hearTv` to the set |
| `save/` | save/load/migrate/export/import | IndexedDB, else localStorage, else the tab itself; `keep.ts` asks the browser not to throw it away and knows where it will |
| `main.ts` | | boot, loop, wiring |

## Loading
`core/net.ts` stands in for `fetch`: it tries again, unpacks what the build has gzipped (`pack` in `vite.config.ts`: shapes, light grid and sounds, which hosts send as they are), and `ahead(files)` fetches in order what is sure to be wanted, so the net works while the processor builds. The lists come from the modules that ask for the files (`lightFiles`, `worldFiles`, `ratFiles`, `handFiles`; `tests/files.test.ts`): a file loaded at the start in a new place belongs on one of them. Pictures go through `render/pictures.ts`, which keeps the file and not the pixels. The triangles of skin, shadow and coat are worked out by `tools/look/bake.mjs`, not in the game.

Shaders are made side by side while files still come in: `shaders` in `render/stage.ts` asks for all that a level can need and `Stage.ready` waits for them before the first picture. Three writes into a shader whether a mesh has a reflection, a map, instances, coloured corners. So what appears only later needs a stand-in from the start: a reflection (`nothingYet` in `render/probes.ts`), a map (the laptop's screen), a thing (`World.samples`, `game/warm.ts`, the ghost in `player/placing.ts`). Without one its shader is made while somebody plays.

## Lost graphics
Phones take the WebGL context away from pages in the background, and drivers restart. Nothing on the chip survives, and the pictures' pixels were let go after they were sent. `Game.keepContext` holds still, `Stage.revive` has everything unpacked again (`ways` in `render/pictures.ts`: a texture made anywhere else has to be registered there with `picture` or `remade`) and photographs light and reflections anew. While the game loads, `Game.warm` begins its first pictures again. It can happen twice in a row and in the middle of any `await`: whoever loads for the chip counts turns (`turns`, `era`, `turn`) and throws away what belongs to an earlier one. The unpacking workers are shared (`holdTranscoder`): stopped too early, they never answer.

## Rat skeleton (fixed names)
All joints have IDENTITY rest rotation in model space (only translations), so `bone.quaternion` is directly a rotation about model axes (+Z nose, +Y up, +X left). Adult scale is built in (model scale 1 = 300 g adult, nose to tail base about 0.21 m).
`root > pelvis > spine1 > spine2 > spine3 > spine4 > neck > head`; `head > jaw, nose, ear_l, ear_r, eye_l, eye_r, whisk_l, whisk_r`;
`spine4 > scapula_l > humerus_l > radius_l > hand_l > fingers_l` (and `_r`); `pelvis > femur_l > tibia_l > foot_l > toes_l` (and `_r`); `pelvis > tail1 > ... > tail12`.
Morph targets on the body mesh, every level of detail: `blink_l`, `blink_r`, `pup`, `fat`, `thin`, `belly`.
Files: `public/assets/rat/rat_lod0.glb` (~57k tris), `rat_lod1.glb` (~15k), `rat_lod2.glb` (~4k), sharing textures in `public/assets/rat/`: `detail` (neutralised fur detail), `normal`, `orm`, `masks` (R bare skin, G hood region, B belly, A fur length), `flow` (fur direction, tangent space).

## Time
`time.speed` scales biology. Behaviour and animation always run at natural pace. Up to 60x needs are lived (they drift with biological seconds and actions satisfy them in biological seconds); above that `sim/care` feeds, waters, ages and socialises statistically and the visible rats keep acting naturally. Time away uses the same statistical step, capped at 3 days, and never kills a rat. A tab that was hidden for a minute or longer counts as time away too (`Game.keepTime`); after ten minutes the rats that were out are back in bed.

With the divider in, each side eats and drinks from its own bowls and bottles (`sim/housing` `sides`, `sim/feeding` `tables`); the divider is refused when a side would have none. An empty bowl (3 days) or bottle (1.5 days) brings a neighbour once; the next time the rescue rings, and then takes the rats in (`sim/neighbour`). The rescue looks in every three weeks (`sim/visits`): good keeping is paid, neglect is put right at your cost.

## Machine etiquette (parallel agents, 4 cores, 15 GB, no GPU)
- Run every headless browser or Blender command through `tools/gate.sh browser <cmd>` / `tools/gate.sh blender <cmd>`. Close browsers when done; never leave one open while you think or edit.
- `tools/shot.mjs` takes screenshots. SwiftShader is slow: use small viewports (960x540), one view at a time.
- Blender 5.3 is available as `python3 -I script.py` with `import bpy`.
- Start your own Vite dev server on your assigned port, and stop only that one.
- Lab pages for a single module go in `app/lab/<module>.html` with `app/lab/<module>.ts`.
- Do not run git commands that change anything; the lead commits. Do not edit files owned by another module.
