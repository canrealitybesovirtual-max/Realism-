# CQC Loop · Zombie Complex: Build Brief for Claude Code

Handoff from planning chat, 2 Dec 2026. This file is the single brief for the new zombie survival map in CQC Loop. Read it fully before touching code.

## 0. Kickoff prompt (paste this into Claude Code)

> Read `zombie-complex/BRIEF.md` fully, then the repo's own CLAUDE.md and status file, then the existing room-streaming, door, water and lighting code. Do not write map code yet. Report back: (1) how the brief maps onto the current code, (2) conflicts, (3) the exact files you will add or change for Phase 1 only. Ask me only for in-game testing.

## 1. Working rules (from the owner)

- **Respond briefly.** Short replies; the owner watches usage.
- **Ask the owner only for in-game testing.** Decide everything else from this brief, the code, and sensible defaults. Say what you decided.
- **Realism first, then optimise.** Shape geometry correctly first, then apply accurate textures and colour schemes. Never trade visual realism for a feature without saying so.
- **Logical, efficient code.** No per-frame allocations, pooled objects, shared materials, data-driven geometry.
- **One piece at a time, fully finished.** Each phase below ends in an in-game test by the owner before the next starts.
- **Single source of truth.** All layout lives in `levels.mjs`. Change it there, run `node validate.mjs`, and only then rebuild geometry.
- This uses the **new** CQC Loop build. Do not copy systems from the old single-file game unless this brief says so.

## 2. The game in one paragraph

A zombie survival mode in CQC Loop, set in a huge Cold War military bunker modelled on the Diefenbunker (Canada). You start trapped in a saferoom on the lowest main level and must escape to the surface through the blast tunnel. The exit needs three things found across the complex: a four-part door code, an exit key, and bolt cutters for the chained tunnel gate. Ammo and food are scarce, so you loot, return to the saferoom to bank items, and push further each trip. Horror is psychological and realistic: blackouts, darkness, sound and scarcity. Zombies are the only fantasy element.

## 3. Scale and replica policy (DECIDED: true 1:1 scale, traced from the tour)

**Real building (from public sources, see §15):** a monolithic concrete box about **154 ft (≈47 m) square**, four levels named **400 (top) → 100 (bottom)**, about 100,000 sq ft and **358 rooms** in total.

**Decision:** build the complex at **true 1:1 scale**, with room positions, sizes, corridors and finishes traced from the museum's virtual tour (it has a floor-plan view per level). Reasons: it is what the tour shows; real doors, stairs, bunks and corridors only read as real at real size; and 358 searchable rooms over four levels, plus the basement, the ≈115 m blast tunnel and the vault tunnel, is a large map in VR at walking speed once scarcity and saferoom round trips are added.

- **`levels.mjs` today is a 160 m game-scale draft.** Keep its room program, item placements, schema, validator and streaming model. **Phase 0 replaces its geometry with the 1:1 traced layout**, same schema, and `validate.mjs` must keep passing.
- Rooms the tour does not show are laid out at real size from the room list in §4, using the same finishes.
- **Never scale geometry.** If testing says the map feels small, add real-type rooms at the edges (storage, plant, quarters); do not stretch the building.
- The basement (game addition) uses the same 1:1 footprint under the 100 Level.

## 4. Real Diefenbunker facts to replicate

Use these as hard constraints unless the tour shows otherwise.

**Structure**
- Floor and roof slabs **5 ft** thick; walls **2.5–4 ft**; surrounded by a 5 ft gravel bed.
- **62 columns**, about 4 ft across, **flaring to 10 ft cones at top and bottom**. Model the flare; it is the signature look of the large rooms.
- Designed for about 565 people for one month without resupply.

**Entrance and exit (400 Level)**
- **Blast tunnel ≈378 ft (≈115 m) long, open-ended, with a right-angle turn to the blast doors**, so the shockwave passes through instead of hitting the doors.
- Tunnel interior: **curved metal walls**, overhead lighting, a **slightly concave, uneven floor** and **a grate across the floor near the entrance**.
- **Freight door (right):** 12 in thick, only opened when no attack risk. **Main doors (left):** airlock system. **Inner door (lead and steel)** closed for contaminated arrivals, who go through two-stage **decontamination (413B):** undress, shower, coveralls and slippers, then the medical centre.
- **Three stairs serve all levels** and each discharges into Level 400. **Two escape hatches (417A, 477B):** pulling a lever behind a steel inner door releases about two tons of gravel and opens a steel ladder to the surface.

**400 Level:** Medical Centre 402A (operating room, laboratory, small pharmacy, male and female wards, X-ray; kept at slightly lower air pressure). Isolation bedrooms 403A/403B **with no inside door handles**. Control room ("black platform"). Secure Telecommunications 424B (keys kept in the adjacent vault, tool silhouette board). Building Systems Computer 436A. Emergency Government Radios 466A. Governor General's Suite 462A. Orderly Room 461B with a **walk-in combination vault**. Telephone switching, telecom maintenance shops, admin offices.

**300 Level (government operations):** War Cabinet Room 313A. Military Information Centre / Federal Warning Centre 343A. Emergency Government Situation Centre 331A (two assessment rooms plus CCTV console). Cabinet Secretariat 332A. Departmental offices (303A, 303B…). **13 ministerial suites** (outer office + two inner offices each). **Prime Minister's Suite 363A** (secretary's office, office, bedroom, dressing room, washroom with shower). OSAX Faraday-cage rooms 307B/327A. CBC studio and control room 344A. Women's quarters 347A/347B.

**200 Level (quarters and services):** Cafeteria for about 150–200 per sitting with a full kitchen. **28 senior officers' rooms** plus a common room. Sleeping quarters with double or triple bunks, **9–21 people per room**. Machinery room mezzanine 243B (about 20% of the level): generator mufflers, air intakes and fans, air-quality sensors, a small workshop. Laundry (four washers and dryers). CANEX.

**100 Level (bottom):** Main machinery room 131A/104A: backup control computer, **four 245 kW generators**, chillers, boiler, water pumps, electrical controls. Filter room (radiation-shielded, chemical/biological/nuclear filters, decon shower). Military sleeping quarters 147B (hot-bunk area for up to 20). Refrigerated area / morgue 161D (**entered down seven steps**). Storage and maintenance rooms (spare parts, food, medical, office supplies, batteries, tools) and a vault-door room for sensitive records. Construction Engineering workshop. **Small personal weapons store in the room under the ramp.** Radiac room off **stairwell #3** (blast, flash and radiation detectors that close the blast valves in about a third of a second). The public accessibility guide notes **no washrooms on the 100 Level**.

**Bank of Canada vault:** reached by a corridor **accessed between the 200 and 100 levels**; the vault tunnel crosses beneath the blast tunnel and the vault sits under the helipad/parking area. It is a **room within a room** with **corner mirrors** so sentries could see the perimeter. Main door figures vary by source (about 10–30 t; four to six people each holding one combination); a smaller safe-like door equalised pressure before opening.

## 5. Level stack, coordinates and heights

- Levels top to bottom: **400, 300, 200, 100, Basement**. The basement is a game addition (owner request): reservoirs and drainage under the 100 Level, flooded to just under knee height.
- Plan units are metres. Plan origin is the box's NW outer corner. Plan +x = east, plan +y = south. In three.js: `world.x = x`, `world.z = y` (north = −Z), `world.y` = up.
- Stairs 1–3 and the dead lift shaft sit at the **same plan position on every level**, so they stack. Stair doors and the lift door face the same corridor on every level.
- Heights are **placeholders until measured in Phase 0**: slab 1.5 m (5 ft); clear ceiling 3.0 m in rooms, 2.7 m in corridors under ducts; doors 0.9 m single leaf / 1.8 m double × 2.1 m high; stair riser ≈0.18 m, tread 0.28 m.

## 6. Level program (summary; full data in `levels.mjs` / `levels.json`)

| Level | Theme | Key spaces | Items / objectives |
|---|---|---|---|
| 400 | Entrance, decon, medical, telecom | Blast tunnel, airlock, freight lock, undress → decon showers, medical centre, isolation 403A/B, secure telecom 424B, orderly room 461B + records vault, escape hatches 417A/477B | **Exit keypad** (airlock), **EXIT KEY** (secure telecom, locked), **Code 4/4** (records vault), Meds (operating room), **chained tunnel gate** |
| 300 | Government operations | Guarded core (War Cabinet, Secretariat, Military Info Centre, Situation Centre) inside a ring corridor; 13 ministerial suites, PM suite, CBC studio, OSAX | **Code 3/4** (War Cabinet), Pistol (PM suite), radio log (CBC studio) |
| 200 | Quarters and cafeteria | 28 SOQ rooms, sleeping quarters 227A–G, cafeteria + kitchen + food store, CANEX, laundry, washrooms, machinery mezzanine **open to the 100 Level below** | **Code 2/4** (mezzanine office), Food (cafeteria, food store), Rifle (sleeping 227A) |
| 100 | Machinery, stores, saferoom (**start**) | Saferoom + store, hot-bunk rooms, filter room, main machinery room, CE workshop, tool crib, food stores, morgue, radiac room, weapons store, records vault, vault tunnel → Bank vault | **START**, **Breaker** (machinery room), **Wrench** (CE workshop), **Code 1/4** (records vault), Guns (weapons store), Food, Rare loot (Bank vault) |
| Basement | Reservoirs and drainage (flooded) | Cracked Reservoir 1 (source of the flood), Reservoir 2, valve room, chlorination, sewage ejectors, sump pit, pump gallery, maintenance store | **BOLT CUTTERS** (maintenance store), pump controls, shutoff valve |

Validated now (`node validate.mjs`): no overlaps, no unassigned floor, every door opens into its room and leads somewhere, every room reachable, streaming budgets met on all five levels.

## 7. Gameplay systems (all decided)

**Run loop:** leave the saferoom, loot, return to bank items in saferoom storage, push deeper or higher. Saferoom is always reachable and safe.

**Escape:** four-part code (one part per main level, on paper notes the player carries) + exit key + bolt cutters. Code is entered on the airlock keypad; key opens the inner door; bolt cutters cut the chain on the tunnel gate. Clues are physical (paper, stencils, markings), never map markers.

**Inventory and HUD:** use CQC Loop's existing VR stowing, holsters and belt. Add a backpack. **No HUD for ammo or rations**; they exist only in the backpack. Items compete for space; drop or store extras in the saferoom.

**Food:** a hunger clock while away from the saferoom; food found deeper and higher is the reason to keep moving.

**Guns:** rarity tiers; one caliber per gun, so finding a gun does not guarantee ammo; worn guns jam or lose accuracy; real magazines, capacities and reload speeds. Pistol is the dependable backup. Reuse CQC Loop's gun handling, recoil and reload systems.

**Injury:** 1 hit = scratch. 2–3 hits = heavy bleeding. 4 hits = bleed out in about 3 minutes unless treated. Bandages and painkillers treat.

**Death:** the backpack and dropped guns stay where you died. The zombie that killed you stays there, **hunched over feeding on the blood beside your pack**, distracted and less alert to noise. Wet chewing sounds give it away. Others in multiplayer can take the pack. A **saferoom mod menu** sets the rule: respawn in the saferoom with empty pockets, or one death ends the game.

**Zombies:** only two types, **slow** and **scary fast**. They hunt by sound; gunfire pulls them. Every level has zombies. A level's population **drops as you kill them** and **grows back the longer you stay away (over in-game days)**. In the dark they rely on sound.

**Power outages:** about once per in-game day, for a few in-game hours. Warning: lights flicker and the HVAC hum stops a few minutes before. Electronic locks and keypads fail during an outage. Emergency lamps stay on only in some corridors and stairwells. Flashlight batteries drain fast. Fix it at the breaker in the 100 Level machinery room with the wrench, or wait it out (costs food and time). Blackouts happen on every difficulty.

**Difficulty:** Easy: a saferoom ammo locker restocks and the exit-key room is easier to reach. Normal and Hard: loot hidden in lockers and drawers, fewer copies; Hard puts the best loot in dark, flooded or guarded places with one or two pickups per category per level. Ammo always rarer than food.

**Props:** sparse, **ransacked and emptied by soldiers who left fast**: open lockers, pulled drawers, tipped cots and chairs, a few barricades, spent casings, a dropped radio, a helmet, torn maps and loose papers. About 3–5 props per room, up to about 8 in big halls.

**Persistence and multiplayer:** saves persist between sessions. Multiplayer is in. Story is in (audio logs and notes about what happened to the garrison; to be written).

## 7b. Access rules (DECIDED)

Every closed door reads clearly as one of three states, and nothing is sealed without a visible physical reason:
1. **Open / unlocked** (the default for almost every room; the place was ransacked).
2. **Locked with a findable way in:** key, code, power (electronic locks fail in blackouts), bolt cutters (padlocks, chains) or wrench (pry).
3. **Sealed, with a visible reason.**

**Sealed (only where truly necessary):**
- **Shafts and risers:** the lift shaft (doors pried half open, dark drop; look in, no entry), plumbing and electrical risers (access panels only).
- **Tank and pit interiors:** reservoirs (walk the railed catwalk only), fuel and day tanks, septic tank, grease trap, sump pits (grated).
- **Anything that would bypass the three-item exit:**
  - Escape hatch rooms 417A/477B are enterable, but the shaft above has collapsed (gravel and twisted ladder): a teaser, not an exit.
  - 100 Level intake and exhaust ducts are blocked by blast valves the radiac system slammed shut.
  - The 12-inch freight blast door is jammed; the airlock is the only way out.

**Gated, not sealed:** Bank vault (combination), secure telecom 424B (exit key inside), weapons store (padlock → bolt cutters), records vaults, pharmacy, OSAX (electronic, needs power).

**No soft-locks.** Any door that can close with the player inside opens from inside or can be pried. Isolation rooms 403A/B keep their real detail (no inside handle): the door is wedged open, and if it shuts it can be pried open with the wrench or opened by a co-op partner.

Sealed spaces get no interior geometry beyond what is visible through their opening, which also saves streaming cells.

## 8. Photorealism spec

**Geometry first.** Real wall thicknesses at the box edge, column flares, door frames with depth, kick plates, ducts and conduit runs on corridor ceilings, cable trays, stair stringers and handrails, tunnel ribs. Bevel every visible edge (small chamfers catch light). No blocky placeholder geometry ships.

**Finishes from references.** In Phase 0 record each space's wall, floor and ceiling finish, door type, light fixture type and spacing, signage style (stencilled room numbers such as `413B`) and sample colours from white-balanced screenshots. Then match with CC0 PBR sets (Poly Haven, ambientCG) or procedural materials, tinted to the sampled colours. Tour screenshots are **reference only**; never ship them as textures.

**Materials.** One shared material per finish across the whole complex (painted concrete, painted block, vinyl tile, terrazzo or concrete floor, steel door paint, galvanised duct, etc.; confirm each from the tour). Wear via world-space grime and edge masks, not unique textures per room. Wetness is baked into roughness: darker, glossier floor near drains and leaks; a **water tide line on basement walls at ≈0.4 m**.

**Lighting.** Bake lightmaps (GI bounce + AO) per streaming cell. Fixtures are emissive geometry in the bake (1960s fluorescent tubes; confirm colour temperature from the tour). **Bake two lightmap sets per cell: normal and blackout** (emergency lamps only). An outage swaps the lightmap texture and fades its intensity; the flicker before it modulates lightmap intensity. That makes blackouts free at runtime.
- One real-time light that casts shadows: the **flashlight** (spot light with a projected cookie texture, 1024 shadow map, short far range). Muzzle flash = brief non-shadowing light or fake glow.
- Tone mapping ACES or AgX, neutral grade, physically sensible exposure.

**Water (basement, plus any puddles).** Clear, still, translucent indoor water under knee height. Cheap shader: tint + fresnel + normal-mapped highlights from the flashlight, depth fade near walls, darker toward edges. **No real-time reflections or refraction copies.** Fake caustics projected on the floor only inside the flashlight cone. Footstep ripple rings as pooled decals. Wading slows movement, adds drag on turns, and changes footsteps.

**Horror through realism.** Sound carries the fear: HVAC hum (stops in a blackout), dripping, distant doors, footsteps, chewing. Use CQC Loop's spatial audio with occlusion through the portal graph. No fantasy effects.

## 9. Performance and streaming spec (Quest 3S first)

**Targets (verify with the profiler on device):** steady 72 Hz minimum, 90 Hz goal. ≤ 50 draw calls per eye view (multiview), ≤ 300k triangles visible, one shadow-casting light, no post-processing in VR, fixed foveation on.

**Known lag causes from earlier builds — do not use:** full-screen post-processing, multiple shadow-casting lights, live reflection probes, background replay recording.

**Streaming model (implemented in `levels.mjs` → `buildCells`).**
- Every room is a cell. Corridors are split into cells by **fire doors** placed automatically about every 26 m (never inside a junction or next to a room door). Fire doors and blast doors are the portals.
- **Loaded now** = your cell + every cell one door away. **Prefetch** = one more door out, built in the background before you can reach it. Everything else on the level is unloaded.
- Budgets: loaded-now ≤ 6,500 m², prefetch ≤ 16,000 m². Current worst cases: 6,045 m² and 9,851 m².
- Render only cells visible through open portals (portal culling). Closed doors block rendering and sound.

**Hitch-free rules.**
1. Each cell is prebuilt data: one merged static mesh per material per cell, props as shared `InstancedMesh` ranges, colliders created once at level load and only **enabled or disabled** at runtime. Nothing is created, compiled or garbage-collected when a door opens.
2. Compile every shader variant on the load screen (`renderer.compileAsync`), and warm every texture (`renderer.initTexture`).
3. Assets: glTF with meshopt or Draco compression, KTX2 textures (transcoded in a worker), one lightmap atlas page per cell (normal + blackout).
4. Time-slice background work to about 2 ms per frame (GPU uploads, collider enables, instance writes).
5. Hysteresis: a cell unloads only after you have been two doors away for a few seconds.
6. Stairwells are the level-change buffer: on a landing, prefetch the stair door cells on the levels above and below; the rest streams during the climb.
7. Zombies come from a fixed pool (GPU-skinned near the player; consider vertex-animation instancing for distant ones) and only spawn in cells that finished loading at least a second ago and are out of view.
8. Per-cell state (looted items, door states, bodies, decals with a cap) is saved and restored with the cell, so persistence costs nothing extra at load.
9. Multiplayer: each client streams cells around its own player; the host simulates zombies in the union of all players' loaded cells.

## 10. Build phases (one at a time; each ends in an in-game test by the owner)

| Phase | Deliverable | Owner's in-game test |
|---|---|---|
| 0 | Reference capture from the virtual tour (see §11), then rewrite `levels.mjs` at 1:1 from the traced plans (same schema; validator passes) | Review the traced plans in `plan-viewer.html` (no headset needed) |
| 1 | Loader: `levels.mjs` → greybox walls, floors, ceilings, doors, stairs per level; streaming cells, fire doors, portal culling; validator in the test suite | Walk 100 Level + basement greybox; check doors, stairs, no hitches at doors |
| 2 | Replica pass on 100 Level + basement: real proportions, columns with flares, ducts, door frames | Walk it; compare to reference photos |
| 3 | Materials + baked lighting (normal + blackout) for 100 Level + basement; water shader | Realism and frame rate check, blackout swap |
| 4 | Sparse ransacked props, item spawns, saferoom storage, backpack | Loot run from saferoom and back |
| 5 | Zombies (slow + fast), sound hunting, feeding-on-death, population over days | Survival run |
| 6 | Repeat phases 2–4 for 200, then 300, then 400 + blast tunnel + exit sequence | Full climb and escape |
| 7 | Blackouts, breaker fix, difficulty, mod menu, persistence, multiplayer pass, story notes | Full playthrough, solo and multiplayer |

## 11. Phase 0: reference capture protocol

Source: the Diefenbunker's virtual tour (works in a browser or VR goggles; floor-plan icon shows each whole level; level selector switches levels). For each level:
1. Screenshot the level's floor plan view. Trace room positions and sizes against it, using door widths (≈0.9 m) as the scale reference.
2. Walk every corridor and every visitable room. For each, capture: wide shot, each wall, floor, ceiling, door (both sides), fixtures and signage.
3. Record in `refs/index.md` per room: room number, name, size estimate, ceiling height estimate, finishes, colours (sampled), fixtures, condition, notes.
4. Mark rooms the tour does not show; those keep the data-driven layout.
5. Keep screenshots in `refs/` for reference only; they are the museum's material and never become game textures.

If a browser tool is not available, ask the owner to capture the floor-plan views and key rooms instead.

## 12. Open items

1. **Remaining lock details:** which key opens each records vault and the pharmacy; where the Bank vault combination is found (suggested: 300 Level Cabinet Secretariat).
2. **Streaming budget numbers** should be lowered after the 1:1 trace (rooms are smaller); keep the rule (your cell + one door loaded, one more prefetched).
3. **Surface ending:** what happens after the tunnel gate.
4. **Numbers:** in-game day length, zombie counts per level and regrowth rate, loot counts per room per difficulty, hunger rate.
5. **Story:** audio logs and notes about the garrison.
6. The dead lift shaft is a game addition; the saferoom, flooding, basement and item placements are game design, not history.

## 13. Files in this handoff

Put this folder in the repo root as `zombie-complex/` (the kickoff prompt assumes that path).

- `BRIEF.md`: this file.
- `levels.mjs`: all level data and the streaming model (ES module). The single source of truth.
- `validate.mjs`: run `node validate.mjs`; must print `ALL OK`.
- `levels.json`: the same data resolved for any tool: rooms with door positions, corridors, stairs, lift, blast doors, fire doors, water, voids, items, and streaming cells with neighbours.
- `plan-viewer.html`: open in a browser (currently shows the 160 m draft; regenerate after the 1:1 trace). Five levels, pan and zoom, tap any room to see what loads with it, "Loading zones" shows corridor cells.

## 14. Superseded

Earlier drafts ("Floor One Level Design", "Level Two Design", the first floor plans with a separate flooded basement under floor one) are replaced by this brief and `levels.mjs`.

## 15. Sources

- Dave's Cold War Canada, "Diefenbunker Guides – Aide-Memoire (1999)": https://davescoldwarcanada.com/?p=1749
- Canadian Consulting Engineer, "Diefenbunker resurrected": https://canadianconsultingengineer.com/features/diefenbunker-resurrected
- Diefenbunker accessibility guide (tunnel floor, 100 Level notes): https://diefenbunker.ca/accessibility/ and https://diefenbunker.ca/?p=916
- Diefenbunker virtual tour page: https://diefenbunker.ca/?p=16793
- Love Property, "Inside the Diefenbunker": https://www.loveproperty.com/gallerylist/254855/inside-the-diefenbunker-the-secret-cold-war-bunker-built-to-protect-canada
- Legion Magazine (vault, tunnel, capacity): https://legionmagazine.com/blast-from-the-past/ and https://legionmagazine.com/?p=38
- Canada's History, "The Blast Doors Are Open": https://www.canadashistory.ca/explore/historic-sites/the-blast-doors-are-open
