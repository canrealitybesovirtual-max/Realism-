# Build: a realistic pet rat life sim (Three.js, browser, phone and desktop)

Build a complete, playable, photorealistic pet rat game set in one small bedroom. I buy rats or breed them, raise them, play with them, train them, and watch them learn, socialise, grow up and age.

**How to work with me**
- Make the design decisions yourself. Do not ask me questions. Only stop when a build is ready for me to test in game, and then give me a short list of what to try.
- Keep replies very short. Do not paste code in chat.
- Write logical, efficient, modular code. Every system must be real: no fake buttons, placeholder text or stubs.
- Realism comes first in looks, movement, behaviour and biology. Nothing cartoonish.
- Run the game and look at screenshots yourself before each hand-off. Fix console errors first.

## Assets (in `/assets`, metres, Y up)

| File | What it is | Place at (x, y, z), rotation Y |
|---|---|---|
| `bedroom.glb` | Furnished bedroom, 4.5 x 3.5 m, 250k triangles | 0, 0, 0 |
| `laptop.glb` | Laptop. The screen is the mesh using material `laptop14_screen.001_Baked` | -2.2, 0.73, -1.62, rot 0 |
| `cage_table.glb` | Wooden table | -2.54, 0, 0.45, rot 90° |
| `rat_cage.glb` | Wire cage, 1.0 x 0.6 x 0.4 m, with tray, perches and feeders. Node `cage_door` is separate, with its origin on the hinge edge | -2.54, 0.80, 0.45, rot 90° |
| `street_rat.glb` | Photoreal rat, 57k triangles, 2K PBR textures. **No skeleton and no animations.** Scale by 2.6 for an adult | in the cage |
| `rat_animations.glb` | Crude low-poly rat with `idle-loop`, `walk-loop`, `run-loop`, `attack`, `death`. **Timing reference only. Never show it** | not shown |

Use only these models. Build small extras (wheel, tunnel, hammock, nest box, water bottle, bedding, chew blocks, treats, maze pieces) as detailed procedural PBR geometry that matches the room.

## 1. Rat body: do this first, it decides whether the game looks real
- Work out the rat's front, legs, ears and tail from the mesh itself, then write a build script that adds a skeleton with smooth skin weights: root, pelvis, 4 spine, neck, head, jaw, 2 ears, 3-4 bones per leg, and 10 or more tail bones. Export `rat_rigged.glb`, plus lower-detail versions of about 15k and 4k triangles.
- Check the weights by rendering extreme poses. No tearing, no collapsing shoulders, no stretched feet.
- Animate procedurally: walk with the correct lateral footfall order, trot, and bound at speed. Plant feet with IK so paws never slide. The spine flexes, the tail follows with spring physics and counterbalances.
- Small living details at all times: breathing, fast whisker and nose twitching, blinking, ear turning, weight shifts.
- Full behaviour set: sniff, rear up, groom face then flanks, scratch, eat holding food in both front paws, drink, climb wire, squeeze through tunnels, dig, carry nesting, stretch, yawn, sleep curled up or in a pile, play-wrestle, startle and freeze, "popcorn" jumps, teeth bruxing with eye boggling.
- Blend between all of these. No snapping.
- Fur: shell or fin fur on the nearest rat, falling back to normal-mapped fur at distance. Coat colour and pattern come from genes through the shader.

## 2. Room and light
- `MeshPhysicalMaterial` where needed, ACES or AgX tone mapping, correct sRGB, image-based lighting, soft window light, warm lamps, contact shadows and ambient occlusion.
- Bake lightmaps for the static room if it improves the look at the same frame rate.
- A day and night cycle changes the window light. Lamps can be switched on and off.
- Curtains sway slightly. Dust shows in the sunbeams.
- Target 60 fps on desktop and at least 30 fps on a mid-range phone, with an automatic quality setting. Merge or instance static meshes, compress textures to KTX2, and update distant or sleeping rats less often.

## 3. Player
- First person at a natural height. Desktop: WASD and mouse. Phone: left thumb stick, drag to look, tap to interact.
- Walk, crouch, sit on the bed, and lean in to the cage for a close-up view with shallow depth of field.
- Collision with walls and furniture.
- Interactions use a believable hand or a clean cursor: open the cage door, offer a treat, stroke, scoop up a rat, let it ride on your shoulder, set it down on the bed or floor.

## 4. Laptop: shop and records
- Click the laptop and the camera moves to its screen, which shows a live, usable interface.
- **Adopt**: breeder and rescue listings with generated rats. Show sex, age, coat, health, temperament and price.
- **Supplies**: food, bedding, toys, bigger housing, vet visits.
- **My rats**: profile, photo, weight curve, trust, skills, and a family tree.
- **Income**: a modest allowance, rehoming well-raised rats to screened homes, and training or show results. No pay-to-win and no real money.

## 5. Biology, kept accurate
- Lifespan 2-3 years. Adults weigh about 250-650 g, males heavier.
- Pregnancy 21-23 days, usually 6-12 pups. Pups are born pink, blind and hairless. Fur shows at about 1 week, eyes open at about 2 weeks, weaning at about 3-4 weeks. Separate the sexes by about 5 weeks. Responsible breeding starts at about 4-6 months.
- Growth is continuous: body scale, head-to-body ratio, ear size, fur length, coordination and energy all change with age. Old rats slow down, thin out and sleep more.
- Mostly active at dusk and night. Rats need company: a lone rat becomes withdrawn.
- **Genetics**: real Mendelian inheritance with two alleles per gene. At minimum: agouti/black, blue dilution, pink-eyed dilution, albino series (hides other colours), hooded pattern, rex coat (dominant), dumbo ears (recessive). Add polygenic size and temperament. Track inbreeding, which lowers health and litter size.
- Handle mating, birth and death tastefully: no explicit content or gore. Death from old age is gentle, with a memorial entry.
- Time controls: pause, real time, and faster speeds, with alerts for important events.

## 6. Minds and learning: the heart of the game
- Each rat has needs (hunger, thirst, sleep, warmth, safety, company, play, curiosity) and a personality (bold, curious, social, food-motivated, calm). A utility system chooses actions, with commitment and small variations so behaviour never looks robotic.
- Real senses: scent is strongest, then hearing and touch, with weak eyesight. A rat only reacts to what it could detect.
- Memory: rats remember places, food, other rats, and how I treated them. New rats hide at first. Trust grows through patience and drops after grabbing or loud noise.
- **Learning must be real**: use reinforcement learning on cue-action pairs (reward, timing, discount, forgetting). Train by clicker and treat: come when called, spin, stand, fetch, jump a gap, press a lever, run a maze. Late rewards teach the wrong thing. Skill shows as fewer errors and less hesitation, not just a number.
- Maze mode: I place walls, and I can watch a rat's path get shorter over repeated runs.
- Rats learn by watching each other, and form friendships and a loose hierarchy. Pups learn from their mother.

## 7. Sound
Synthesise or use CC0 sounds: footsteps on wire, wood and bedding, chewing, bruxing, squeaks, the wheel, the water bottle, room tone and outside ambience. Position every sound in 3D.

## 8. Interface and saving
- Minimal and elegant. No floating bars over rats. Read them by body language, with details in a panel when I select one.
- Autosave to IndexedDB with versioned saves, plus export and import. Time away counts, but with a safe limit so rats never die while I am offline.

## Technical
- Vite, TypeScript and a pinned recent version of Three.js. Separate modules for rendering, rig and animation, AI, learning, genetics, life cycle, economy, interface and saving.
- Fixed-step simulation separate from rendering. Reuse objects and avoid allocating in the frame loop.
- Unit tests for genetics, life cycle, learning and save migration.

## Order
Finish and check each stage before the next. Stop for my in-game test after stages 1, 3 and 5.
1. Room, lighting, player, and one rigged rat that moves convincingly in the cage.
2. Needs, senses, behaviours, cage items and handling.
3. Laptop, adoption, supplies, multiple rats and social life.
4. Genetics, breeding, pups, growth and ageing.
5. Training, mazes, sound, polish, performance and saving.

**Done means**: a stranger watching a rat in the cage for one minute believes it is alive.
