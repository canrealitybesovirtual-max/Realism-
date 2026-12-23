# Checklist (from docs/BRIEF.md)

Status: `[ ]` open, `[~]` built, not yet checked in the running game, `[x]` checked in the running game.

## 1 Rat body
- [ ] 1.1 Skeleton (spine, neck, head, jaw, ears, legs, 12 tail bones) and smooth weights, build script, three levels of detail
- [ ] 1.2 Extreme poses rendered: no tearing, collapsing or stretching
- [ ] 1.3 Walk (lateral footfalls), trot, bound; planted paws never slide; spine flex; tail spring
- [ ] 1.4 Always alive: breathing, whiskers, nose, blinking, ears, weight shifts
- [ ] 1.5 Every behaviour in the brief, blended, no snapping
- [ ] 1.6 Shell fur up close, normal-mapped at distance, coat from genes

## 2 Room and light
- [ ] 2.1 Physical materials, tone mapping, image-based light, window light, lamps, contact shadows, occlusion
- [ ] 2.2 Baked light maps
- [ ] 2.3 Day and night, lamps on and off
- [ ] 2.4 Swaying curtains, dust in sunbeams
- [ ] 2.5 60 fps desktop / 30 fps phone, automatic quality, merged meshes, KTX2, distant rats updated less

## 3 Player
- [ ] 3.1 Desktop and phone controls
- [ ] 3.2 Walk, crouch, sit, lean in with shallow focus
- [ ] 3.3 Collision
- [ ] 3.4 Hand: door, treat, stroke, scoop, shoulder, set down

## 4 Laptop
- [ ] 4.1 Live usable screen
- [ ] 4.2 Adopt
- [ ] 4.3 Supplies, housing, vet
- [ ] 4.4 My rats: profile, photo, weight curve, trust, skills, family tree
- [ ] 4.5 Income: allowance, rehoming, shows and training

## 5 Biology
- [ ] 5.1 Lifespan, weights, pregnancy, litters, pup milestones, weaning, separation, breeding age
- [ ] 5.2 Continuous growth and ageing
- [ ] 5.3 Night activity, need for company
- [ ] 5.4 Mendelian genetics, polygenes, inbreeding
- [ ] 5.5 Tasteful mating, birth, death, memorials
- [ ] 5.6 Time controls and alerts

## 6 Minds
- [ ] 6.1 Needs, personality, utility choice with commitment and variation
- [ ] 6.2 Real senses
- [ ] 6.3 Memory and trust
- [ ] 6.4 Real reinforcement learning, clicker, tricks
- [ ] 6.5 Maze mode, paths shorten over runs
- [ ] 6.6 Observational learning, friendships, hierarchy, mothers and pups

## 7 Sound
- [ ] 7.1 All sounds, positioned in 3D, ambience

## 8 Interface and saving
- [ ] 8.1 Minimal interface, no bars over rats, panel when selected
- [ ] 8.2 Autosave, versions, export and import, safe time away

## Technical
- [ ] T.1 Vite, TypeScript, pinned three, separate modules
- [ ] T.2 Fixed step apart from rendering, no per-frame garbage
- [ ] T.3 Unit tests: genetics, life cycle, learning, save migration

## Done means
- [ ] D.1 A stranger watching a rat in the cage for one minute believes it is alive
