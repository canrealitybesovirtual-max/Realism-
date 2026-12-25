# Checklist (from docs/BRIEF.md)

Status: `[ ]` open, `[~]` built, not yet checked in the running game, `[x]` checked in the running game.

## 1 Rat body
- [x] 1.1 Skeleton (spine, neck, head, jaw, ears, legs, 12 tail bones) and smooth weights, build script, three levels of detail
- [x] 1.2 Extreme poses rendered: no tearing, collapsing or stretching
- [x] 1.3 Walk (lateral footfalls), trot, bound; planted paws never slide; spine flex; tail spring
- [x] 1.4 Always alive: breathing, whiskers, nose, blinking, ears, weight shifts
- [x] 1.5 Every behaviour in the brief, blended, no snapping
- [x] 1.6 Shell fur up close, normal-mapped at distance, coat from genes

## 2 Room and light
- [x] 2.1 Physical materials, tone mapping, image-based light, window light, lamps, contact shadows, occlusion
- [x] 2.2 Baked light maps
- [x] 2.3 Day and night, lamps on and off
- [x] 2.4 Swaying curtains, dust in sunbeams
- [~] 2.5 60 fps desktop / 30 fps phone, automatic quality, merged meshes, KTX2, distant rats updated less (built and measured without a graphics card; frame rate on real machines still to be seen)
  Optimisation pass, same picture (software graphics, only the ratios count; old and new measured in turns): drawing 15-35 % quicker by view and level, 12 rats 12 % less work and 27 % less garbage a frame, shaders at the start 40 % fewer (medium) and none made while playing, JS memory 150 -> 93 MB, textures -15 %, 8-16 % less to download before the door opens. Compare with `tools/perf.mjs` and `tools/same.py`: at medium and high ten views each stay the same but for a faint difference.

## 3 Player
- [x] 3.1 Desktop and phone controls
- [x] 3.2 Walk, crouch, sit, lean in with shallow focus
- [x] 3.3 Collision
- [x] 3.4 Hand: door, treat, stroke, scoop, shoulder, set down

## 4 Laptop
- [x] 4.1 Live usable screen
- [x] 4.2 Adopt
- [x] 4.3 Supplies, housing, vet
- [x] 4.4 My rats: profile, photo, weight curve, trust, skills, family tree
- [x] 4.5 Income: allowance, rehoming, shows and training

## 5 Biology
- [x] 5.1 Lifespan, weights, pregnancy, litters, pup milestones, weaning, separation, breeding age
- [x] 5.2 Continuous growth and ageing
- [x] 5.3 Night activity, need for company
- [x] 5.4 Mendelian genetics, polygenes, inbreeding
- [x] 5.5 Tasteful mating, birth, death, memorials
- [x] 5.6 Time controls and alerts

## 6 Minds
- [x] 6.1 Needs, personality, utility choice with commitment and variation
- [x] 6.2 Real senses
- [x] 6.3 Memory and trust
- [x] 6.4 Real reinforcement learning, clicker, tricks
- [x] 6.5 Maze mode, paths shorten over runs
- [x] 6.6 Observational learning, friendships, hierarchy, mothers and pups

## 7 Sound
- [x] 7.1 All sounds, positioned in 3D, ambience

## 8 Interface and saving
- [x] 8.1 Minimal interface, no bars over rats, panel when selected
- [x] 8.2 Autosave, versions, export and import, safe time away

## Technical
- [x] T.1 Vite, TypeScript, pinned three, separate modules
- [x] T.2 Fixed step apart from rendering, no per-frame garbage
- [x] T.3 Unit tests: genetics, life cycle, learning, save migration

## Done means
- [~] D.1 A stranger watching a rat in the cage for one minute believes it is alive
