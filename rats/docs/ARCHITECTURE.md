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

## Hands at work
- What a hand does is a task: a generator (`player/chores.ts`, `shifting.ts`, `carrying.ts`) that goes one step per frame, started with `Hands.start(task, then, has)`. The world changes when the hand is there and goes along with it, never by a clock of its own: `World.leadDoor`, `leadLid`, `pour` / `spill` (pellets that count when they land), `take` / `letGo` (see "A thing of the cage in the hand"), `brush(at, share)`; `Stage.curtainEdge` says where the edge of a curtain is. A task cleans up in `finally`, for it can be called away in any frame. While time stands still so do the hands. Whoever takes a rat away from outside a task (`Player.outing`, `Player.home`) calls `Hands.cancel` when it was in one of them.
- One frame (`Hands.update`): tasks and touching say where a hand is wanted, both arms move (`Limb.update`), and only then what they hold is put where they now are: rats by `Carrying.settle`, things by `Ctx.follow`.
- What is in the fingers (`hand/props.ts`): one only says what a hand should have (`Hands.start(.., has)`, `Ctx.hand(side, has)`). It goes down out of the picture to put away and to fetch (`Props.swap`), and the task goes on when it has it. `show` is for what is given away in the picture.
- No hand is ahead of its owner or left behind by him: a task or a held out treat waits while `Hands.far` (still on one's way), and `Act.go` waits (`leaving`) until the arm is out of the cage.
- `Player.enter` from outside lets the hands finish at the cage first and returns whether one goes there.
- `Ctx.hand(side)` chooses the hand, `Ctx.suit(place)` takes the other one when only that gets there, `Ctx.work` is the place that belongs in the picture (`lean.ts` looks for a view past sleeve and door leaf). Which hand gets there is tried with `CageSpace.reach`, not guessed.
- With no task to do (`player/touching.ts`) a hand strokes, lies open on the bedding or holds out a treat. A treat is held out by whichever hand gets there (`may`, `cannot`), turned so that the gap between thumb and forefinger looks at the face (`opens`, as far as wrist and doorway allow: `Grip.turns`); where that gap is the rats are told with the offer (`open`), and they come round to it, or shuffle, their face to it all the while, while the hand hangs still.
- One points through the open doorway, not at the leaf that hangs open before it (`inDoorway` in `aim.ts`).
- One arm (`hand/limb.ts`): `to` (in the room), `into` (through the door), `rest`; `haste` and `top` are how briskly. Everything that moves is eased by `glide` (`ease.ts`). `firm`: it has hold of something that moves, and goes with it exactly. `around`: its fingers close on a body until they touch it (`hand/lie.ts`). `upright`: what it holds stays upright on the way down.
- One way in (`reach.ts`): `CageSpace.reach` finds the pose at the end of the way and the place in the door for it, `Limb` brings the hand there. Both keep to the same `limits` and the same `lineUp` (hand), `thread` and `inSleeve` (sleeve), so that what was found can be done. The open leaf is gone round: `pastLeaf` leads a hand round its free edge, `roundLeaf` bends the arm round it, `beforeLeaf` keeps one that is in there before it, `offLeaf` what is held ready. `level` is for things that are taken as they stand, `long` for what is as long as the door is wide.
- `tests/handkit.ts` has the real skin of both arms, so that tests can ask where a fingertip or a sleeve is (`tests/chores.test.ts`), `tests/fleshkit.ts` that of the rats as well (`tests/hold.test.ts`); `tests/playkit.ts` alone knows wrist, elbow and shoulder. `tests/anykit.ts` plays anything at any time and has a witness watch it.

## A thing of the cage in the hand
- What stands in the cage goes from place to place in a hand: `player/shifting.ts` (reach, wait for whoever is in it, close, lift, carry, set down), `player/route.ts` (the way through the cage for the thing as it is), `player/hand/holds.ts` (where a hand takes hold of each thing, and how). The bottle hangs outside and has a way of its own (`bottle` in `player/chores.ts`). What one hand cannot do (`Shift.awkward`: too wide for the door, no way through, two hands needed) is done while the eyes are shut (`Ctx.blink`). A thing that is nudged while the hand comes is reached for anew where it lies then.
- `World.take(id)` puts a thing in the hand: it stands nowhere, offers nothing and is nobody's way, but it stays in `state.items` at its old place with `held` set, so a save written meanwhile is a good one. The hand moves the `Placed` it gets back; `letGo` ends it, always in a `finally`. `World.standing(id)` is null for what is in a hand. `Ctx.follow` moves it along after the hands of that frame are known.
- `World.ask` makes a rat get off a thing or out of the way; `world/aboard.ts` says who is in it or on it. No thing is taken up with a rat on it, except pups, who go with their nest box.
- `Commands.check(id, to)` says why something may not go there, before a hand reaches for it, and `refill(id, true)` the same for food, water and paper. `move`, `store` and `refill` change the state in the frame in which the hand does it, and the laptop calls the same ones.
- A layout change leaves what stands well where it is (`world/layout.ts`); a leaning ramp keeps its `rise`; what has no room any more goes to the cupboard, and is said.
- Bedding and the shade on it glide to a new layout (`Bedding.slump`, `darken` in `world/look/view.ts`). `Bedding.height` is how it lies now, `lies` where it will end.

## Behind closed eyes
What hands and feet cannot do in the picture happens while the eyes are shut for a moment: `Player.dark(what)` closes them, does it when all is dark, and opens them again; asked again meanwhile, it does one after the other. The maze, the show, bringing everybody home and the things no hand gets through the door go that way. It is a last resort: nothing that a hand can do is done there.

## What a rat has in its paws and mouth
- One owner, one system. `Agent.take(food, grams, whole)` gives it a piece, and it has that whatever it does next, until it is eaten (`munch` in `mind/daily.ts`), let go (`letGo`: a pellet falls into the bedding, the rest of a treat stays there for whoever comes) or taken away. `holds` says from which moment on something is between its teeth. A plan that ends in the middle goes through `drop`.
- The picture is `rig/held.ts` and nothing else: the piece goes from the teeth to the hands and back with the bites, gets smaller by `act.left`, and falls when it is let go. What a hand gives away is handed over by `RatView.given`: it goes on from where it was between the fingers.
- A ball between the teeth is no thing of the cage for as long as that lasts: `act.turn` keeps how it lies in the world, it is laid down as it was carried, and `save/asLeft.ts` puts it into a save that is written meanwhile. A pup hangs from its mother's teeth as `RatRuntime.teeth` says.

## Rat skeleton (fixed names)
All joints have IDENTITY rest rotation in model space (only translations), so `bone.quaternion` is directly a rotation about model axes (+Z nose, +Y up, +X left). Adult scale is built in (model scale 1 = 300 g adult, nose to tail base about 0.21 m).
`root > pelvis > spine1 > spine2 > spine3 > spine4 > neck > head`; `head > jaw, nose, ear_l, ear_r, eye_l, eye_r, whisk_l, whisk_r`;
`spine4 > scapula_l > humerus_l > radius_l > hand_l > fingers_l` (and `_r`); `pelvis > femur_l > tibia_l > foot_l > toes_l` (and `_r`); `pelvis > tail1 > ... > tail12`.
Morph targets on the body mesh, every level of detail: `blink_l`, `blink_r`, `pup`, `fat`, `thin`, `belly`.
Files: `public/assets/rat/rat_lod0.glb` (~57k tris), `rat_lod1.glb` (~15k), `rat_lod2.glb` (~4k), sharing textures in `public/assets/rat/`: `detail` (neutralised fur detail), `normal`, `orm`, `masks` (R bare skin, G hood region, B belly, A fur length), `flow` (fur direction, tangent space).
What a rat is made of for others to keep out of is `RatRuntime.flesh`: balls of four numbers, and six more at its end that are none (how it lay a step ago).

## Time
`time.speed` scales biology. Behaviour and animation always run at natural pace. Up to 60x needs are lived (they drift with biological seconds and actions satisfy them in biological seconds); above that `sim/care` feeds, waters, ages and socialises statistically and the visible rats keep acting naturally. At a day a minute they keep the hours of the light one sees go by (`Hub.dayInAMinute`): in bed as it gets day, out at dusk. Time away uses the same statistical step, capped at 3 days, and never kills a rat. A tab that was hidden for a minute or longer counts as time away too (`Game.keepTime`); after ten minutes the rats that were out are back in bed.

With the divider in, each side eats and drinks from its own bowls and bottles (`sim/housing` `sides`, `sim/feeding` `tables`); the divider is refused when a side would have none. An empty bowl (3 days) or bottle (1.5 days) brings a neighbour once; the next time the rescue rings, and then takes the rats in (`sim/neighbour`). The rescue looks in every three weeks (`sim/visits`): good keeping is paid, neglect is put right at your cost.

## Births and deaths
Births and deaths happen where one expects them (`sim/nest`): a doe is in the nest for her litter (or brought home for it), and a rat whose time has come goes to bed, asleep, hours before. Nobody vanishes in sight: whoever leaves the records goes behind shut eyes (`game/leaving`), one that has died only when goodbye has been said.

## Homes kept by earlier versions
`save/migrate.ts` brings them up to date, and `save/repair.ts` mends what cannot be (a rat that was in the hand or on the shoulder is in the cage). `tests/homes` has some that the game wrote before hands moved things about, `tests/oldhome.test.ts` opens them: add one whenever what is saved changes.

## Machine etiquette (parallel agents, 4 cores, 15 GB, no GPU)
- Run every headless browser or Blender command through `tools/gate.sh browser <cmd>` / `tools/gate.sh blender <cmd>`. Close browsers when done; never leave one open while you think or edit.
- `tools/shot.mjs` takes screenshots. SwiftShader is slow: use small viewports (960x540), one view at a time.
- Blender 5.3 is available as `python3 -I script.py` with `import bpy`.
- Start your own Vite dev server on your assigned port, and stop only that one.
- The trailer is filmed in the running game: `lab/film.ts` stops its clock and takes it on picture by picture (24 a second, the same from run to run), `lab/shots.ts` holds what happens in every shot, `tools/trailer/board.json` when and how it is seen. `tools/film.mjs` writes the pictures and what was heard, `tools/cut.mjs` plays that through the real mixer and puts pictures, words, sounds and music together.
- Lab pages for a single module go in `app/lab/<module>.html` with `app/lab/<module>.ts`.
- Do not run git commands that change anything; the lead commits. Do not edit files owned by another module.

## Looking at single frames
`tools/frames.mjs` plays the real game through its own buttons, keys and pointer in steps of 1/60 s, writes every step down, judges it and draws any step again.
- Whole example: `tools/gate.sh browser node tools/frames.mjs tools/frames/example.mjs --stub --out /tmp/look`. No server is needed; it serves the working copy it lies in.
- `--stub` draws nothing until a picture is asked for: open in 6 s, about 10 ms a step; the first picture takes 40 s (shaders), each one after it 1 to 2 s.
- The same steps give the same record to the last bit; the number in the last line says so. Another `--seed` is another evening.
- What can be asked for in a steps file stands at the top of `tools/frames.mjs`: `g.press(/text/)`, `g.click('r12')`, `g.until(() => so, seconds)`, `strip`, `watch`, `shot`.
- It leaves `findings.txt` (what cannot be so, with step and time), `story.txt` (what happened, in words) and the contact sheets; `--record` everything as JSON.
- The limits, each with its reason, are one table at the top of `tools/frames/judge.mjs`; what is left out there (out of the picture, behind the veil) is counted in the report.
- `record.ts` writes down, `flesh.ts` finds what goes through what, `judge.mjs` judges, `page.mjs` opens the game and holds its clock still; `drive.mjs` is shared with `tools/play.mjs`.
- A finding is a hint: look at it in a strip, `list: [n - 2, n - 1, n, n + 1]`, from the player's eyes and from a free camera, before mending anything.
