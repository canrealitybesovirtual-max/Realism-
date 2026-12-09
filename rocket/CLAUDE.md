# CLAUDE.md — Fly Me to the Moon (rocket engineering & orbital flight sim, GREY-BOX PHASE)

## Game concept (user)
Fly Me to the Moon is a first-person rocket engineering and spaceflight sandbox for PC and VR where you build a ship from the hangar floor up, inspect it at 1:1 scale, climb inside the hatch, and launch into a living, procedurally generated solar system governed by realistic orbital physics. Whether you aim for the Moon, slingshot past it toward distant planets and deep space, or navigate fiery Earth re-entries, it balances tactile aerospace realism and walkable zero-G ship interiors with an instant creative mode so you can either engineer serious interplanetary missions or strap together an absurd contraption just to see how far it goes.
Game bible (shared doc): https://claude.ai/artifact/UwCz7M7ctDbXDHkKhfQNKF

## Multiplayer rules (PC, VR and phone cross-play, must stay compatible)
- One protocol for every device (`NET_PROTO`; bump it on ANY message or physics-constant change; a mismatch refuses the link with "both reload").
- Device-independent data only: people in the site-local frame (head pose; VR adds hand poses, PC hands are drawn at the sides), vessels in ECI (Earth-fixed when attached), craft as a parts list. Never send screen, input or device-specific values.
- The host owns the clock (simT) and the effective warp = lowest of every player's request and situation cap. Joiners steer their clock onto the host's (jump when not flying, slew when flying).
- Each player flies their own vessel from their own pad (host A, joiner B). Remote vessels are dead-reckoned (Kepler when coasting above 100 km) with corrections blended over 0.3 s.

## Phase Rule (READ FIRST)
**This phase is grey-box only.** Build every environment and part as untextured blockout geometry at true 1:1 scale.
- No textures, no image maps, no decals, no PBR detail, no post-processing beauty passes.
- Materials: `MeshStandardMaterial`, flat greys only. Use value shifts (not color) to tell categories apart:
  - Structure `#808080`, Tanks `#9a9a9a`, Engines `#555555`, Crew parts `#b5b5b5`, Interactive/hatches `#d0d0d0`, Ground `#6a6a6a`, Ocean `#4a4a4a`.
- 1 unit = 1 m. Real dimensions everywhere (doors 2.1 m, stair risers 0.18 m, ladder rungs 0.3 m).
- Texturing/art pass happens ONLY after the user approves the grey-box in-game.

## Deliverable
- One `index.html` for code. Data assets only in `rocket/assets/`, each built by a script in `rocket/tools/` from a cited public source (user approved, Dec 9). No placeholder stubs or TODOs.
- Three.js r187 via CDN ES modules (`importmap`), `BufferGeometryUtils.mergeGeometries`, `VRButton`.
- Controls: PC (WASD + mouse, pointer lock) and WebXR VR (controller ray UI, teleport + smooth locomotion).

## Environments to Block Out
**Huge open:**
- Earth: sphere R = 6,371,000 m, grey LOD terrain patches near the camera, flat ocean shell.
- Coastal equatorial launch complex: pad + flame trench, service gantry with walkable levels and elevator, crawlerway, assembly hangar (VAB-scale, ~160 m tall), control bunker, splashdown ocean.
- Space: InstancedMesh starfield (single draw call).

**Closed:**
- Hangar interior (rocket assembly floor, catwalks).
- Walkable interiors: 1-crew pod, 3-crew capsule, hab cabin with airlock, cupola.

## Modes
- **Engineering (default):** mass depletion, finite propellant, Isp-based thrust, drag, G-force and thermal failure.
- **Creative toggles (live):** Infinite Fuel, Indestructible, Zero-G, Hangar Jetpack, Instant Orbit Warp.

## Parts Catalog (sizes 1.25 / 2.5 / 3.75 m, top/bottom/radial snap nodes)
- Command: 1-crew pod, 3-crew capsule, hab cabin (airlock), cupola, drone guidance ring.
- Propulsion: LF/OX tanks (S/M/Jumbo), gimballed sea-level engine, vacuum engine, radial SRB, 4-way RCS + monoprop tank.
- Staging/Aero: stack decoupler, radial separator, nosecone, fairing, delta fins, grid fins, struts, docking port.
- Re-entry/Landing: ablative heat shield, drogue + main chutes, landing legs, solar panels, batteries.
- Use realistic stats modeled on real hardware (Merlin / RL-10 class engines, real tank dry-mass ratios).
- Editor: snap nodes, no overlap, live CoM and CoT vectors, drag-and-drop staging list.

## Physics (all Float64 JS numbers)
- μ = 3.986004418e14 m³/s². Gravity: g = μ / r².
- Earth rotation: 465 m/s at the equator, applied to the launch state.
- Thrust: F = ṁ · Isp · g0, with Isp interpolated between sea-level and vacuum by ambient pressure.
- Mass flow depletes propellant every tick. Δv readout uses Tsiolkovsky.
- Atmosphere: ρ(h) = 1.225 · e^(−h/8500), cut off above 100 km.
- Drag: F = ½ ρ v² Cd A (relative to the rotating atmosphere).
- Heating: q ∝ ρ v³. Only heat-shield parts facing retrograde survive. Track per-part temperature.
- Parachutes: drogue deploys at a safe dynamic pressure, then main deploys; deployment above the limit tears them.
- Orbit: Kepler elements from the state vector, a predicted conic line, and Ap/Pe/velocity readouts.
- Time warp 1×–1000×. Above 4×, coast on rails (analytic Kepler); only physics-tick while thrusting or in atmosphere.
- Fixed `dt = 1/120` with an accumulator. Rendering is fully decoupled.

## Architecture Rules
- `WebGLRenderer({ antialias: true, logarithmicDepthBuffer: true })`.
- **Floating origin:** true positions are Float64. Rebase the scene when the ship is more than 2,000 m from the origin.
- **Interiors:** the player moves inside a stationary local proxy box. Only the camera is transformed to world space, so walking stays stable under thrust and rotation.
- EVA: zero-G jetpack exit through the airlock while in orbit.
- On launch, merge static hull meshes per stage with `mergeGeometries`. Split them again on staging.
- Starfield and surface scatter use `InstancedMesh`. Keep draw calls minimal.
- Code must be logical, efficient and realism-first. No dead code.

## Critical Gotchas (must handle)
- **Pin the CDN version** in the importmap and check that r187 exists. Addons load from `three/addons/...` (`webxr/VRButton.js`, `utils/BufferGeometryUtils.js`).
- **Serve over localhost/HTTPS.** WebXR (Quest) needs a secure context, and pointer lock needs a user click.
- **Float32 vertex limit:** at 6.4e6 m, float32 precision is only ~0.5 m. Build near-camera terrain as local patches with their own origin. Never put the full-detail Earth in one mesh.
- **Inertial frame (ECI):** run physics in the inertial frame and rotate the Earth mesh. Drag uses air-relative velocity `v − ω×r`. The pad and landed craft move with the ground.
- **Integrator:** use RK4 or velocity Verlet. Plain Euler drifts orbits. Renormalize the attitude quaternion every tick.
- **Time-warp cap:** 1000× at 120 Hz is too many steps. Cap substeps per frame (e.g. 2000) to avoid a spiral of death. Above that cap, go on rails, or limit warp while thrusting or in atmosphere.
- **Vessel = one rigid body:** sum mass, CoM and inertia tensor from the parts, and recompute on every burn tick and staging event. No per-part joint physics (too expensive). Struts raise the structural G limit.
- **Attitude control:** torque comes from engine gimbal, RCS and fins. Pair this with an SAS hold mode (prograde, retrograde, kill-rotation) so the craft is flyable.
- **Heating:** only exposed leading parts along the airflow take flux. Parts shielded behind a heat shield are protected.
- **Debris:** staged parts become separate vessels on rails. Despawn them past ~25 km or on impact.
- **Zero allocations per frame:** reuse Vector3/Quaternion scratch objects.
- **Grey-box rendering:** one directional light (sun) plus a hemisphere fill. Shadows only near the camera or off. No atmosphere shader yet.
- **Save/load craft** as JSON in localStorage so designs survive a reload.

## Build Passes (stop after each one for user in-game testing)
1. Physics core + Earth + launch complex grey-box + floating origin + PC controls.
2. Parts catalog + hangar editor (snapping, CoM/CoT, staging).
3. Flight: staging, map view, orbit prediction, time warp, re-entry, chutes, landing.
4. Walkable interiors + EVA + creative toggles + full WebXR.

## Testing
Ask the user to test in-game after each pass. Don't ask any other questions; choose sensible realistic defaults.

## Flaws found in this spec, and how we handle them (ease of use + replayability)
Fixed in pass 1:
- Real-scale orbit (~9.4 km/s, 8 min ascent) is brutal for new players → **G ascent assist**: pitch program with a low-AoA limit through max-Q, auto-staging, then closed-loop upper-stage insertion (linear-acceleration profile to 200 km, cutoff at circular speed). Any steering input hands control back. Tested headless: 206 × 192 km, max-Q 42 kPa, 4.2 G limit.
- A 1:1 complex is a long walk (VAB 1.4 km away, 160 m tall) → fast travel keys 1-6, elevators (gantry 13 levels, VAB catwalks), B boards from anywhere.
- Hold-down realism without frustration: ignition first, clamps release after 2.5 s only if TWR > 1 ("clamps held" message otherwise).
- Time warp silently capped → HUD says why (thrusting / atmosphere / on foot) and on-rails warp drops to 4× when you hit the atmosphere.

Fixed in pass 2:
- Nobody must build before flying: 3 stock presets (Falcon-class 3-crew, Atlas-class 1-crew + 2 SRB, sounding hop drone with chutes), the last design is the default launch craft.
- Unstable designs flew too well → CoP + aero torque (slender-body nose force, crossflow at the area centroid, fin lift, chute pull), off-axis thrust torque; editor shows CoM / CoP / CoT markers.
- Editor misplacement → snap nodes only (stack t/b, separator o, radial hull sides), overlap and 9 m gantry clearance check, ghost dark when it does not fit, delete takes the subtree and symmetry partners.
- Staging confusion → auto staging by stack depth (engines deepest first, decoupler fires with the next ignition, separators / fairings after, chutes last); drag chips for manual; HUD lists what the next stage does; Δv / TWR / burn time per burn from a staged burn-out simulation.

Planned (each later pass must add its part):
- Pass 2 leftovers: part costs (career budget), a staging warning when a stage drops the only command part.
- Pass 3: quicksave / quickload of the flight (F5 / F9), not just the craft; manoeuvre nodes; landing assist for boosters; heat on leading parts only.
- Replayability: mission board in the bunker with seeded contracts (orbit X with inclination Y, rendezvous with a staged booster, splash inside a recovery box, land a booster on the pad, payload to GTO), score by Δv spent and accuracy, personal records in localStorage; random launch weather (winds aloft, gusts at max-Q) and launch windows; optional failures (engine-out, ignition limits, valve sticks) as an Engineering+ toggle.
- Interiors / VR (pass 4): long ascents seated in VR need comfort (fixed horizon option, vignette), and a cockpit view of the HUD numbers.

## Pass log
### Pass 1 (done; in-game check needed)
- `rocket/index.html`: Earth (far shell RE-600 m + 3 tangent-plane LOD patches with own origins and holes), coastal equatorial site (pad mound, flame trench + deflector, hold-down table, 13-level gantry with switchback stairs at 0.18 m risers and an elevator, crew access arm aligned to the capsule hatch, 1 km crawlerway with a 5 % ramp, VAB 158 × 218 × 160 m with 139 m door, catwalks at 40 / 80 / 120 m and an elevator, mobile launcher platform, bunker with consoles, beach and ocean), one-draw starfield, ECI physics (RK4 1/120 s, Earth rotation, air-relative drag, Isp(p) thrust, propagating mass / CoM / inertia, gimbal + RCS torque, SAS hold / prograde / retrograde), staging into on-rails debris, Kepler readouts and on-rails warp, G and q·α structural failure, landing / splashdown / crash, floating origin (2 km).
- Default vehicle (until the editor in pass 2): Falcon-class 2-stage, 558 t, 9 × Merlin-class (914 kN vac, Isp 282/311), Merlin-Vac class (981 kN, 348 s), 3-crew capsule 9.5 t with RCS.
- Test hook: `?test` exposes `window.__sim` (run, walk, liftKey, elements...).

### Multiplayer + VR basics (done; Quest check needed)
- PeerJS 1.5.4 (CDN +esm, loaded only when hosting / joining), 4-digit code, `?broker=host:port` for a self-hosted relay, `?host` / `?join=1234`. Two pads (B at z -400 with a crawlerway spur).
- Pose packets 20 Hz on an unreliable channel (head, hands, feet, vessel state), hello / craft / ping on a reliable one. Avatars play back 100 ms late, interpolated.
- WebXR: VRButton, rig, local-floor; walking left stick (head-relative), snap turn, controllers mapped in the H panel; head-locked HUD panel.
- Tested headless (two pages, local `peerjs` server): avatar 0 m from the other player, clocks within 0.1 s after 1000x warp, warp = lowest request, remote rocket 0.0 m error in flight. Not tested: a real headset.

### Terrain: real Earth, low cost (done; in-game check needed)
- Site moved to the real Guiana Space Centre ELA-3 (5.239°N, 52.768°W): coastal, near-equatorial, ocean to the NE. Inclination from a due-east launch: 5.24°.
- `assets/earth_dem.bin.gz` (2.7 MB) from NOAA ETOPO1 (public domain) via ERDDAP, built by `tools/make_dem.py`: global 0.1° grid + 1' grid within ±4° of the site, row-delta int16, ocean = -1. Fractal detail below grid scale (also roughens coasts; open ocean gets none, so no fake islands). The complex footprint (FLAT) is levelled to the site's real height with a 400 m blend.
- Five tangent-plane rings (4 / 24 / 150 / 900 / 5000 km, ~96² cells, own origins), each hiding with altitude; an outer ring cuts its hole round the inner ring's current centre. Rebuild ~5 ms, only when a ring crosses its snap (size/8). Far shell 384 × 192 for whole-Earth views.
- Aerial haze: FogExp2, ~40 km visibility at sea level, scaled by air density at the camera, off above 100 km; colour = sky.
- Fast travel 6 = first water due east (~6.3 km).

### Pass 2: parts, hangar editor, aero (done; in-game check needed)
- Catalog (71 templates incl. size variants, sizes 1.25 / 2.5 / 3.75): LF/OX and LH2/LOX tanks S/M/J (bulk density 1030 / 344 kg/m³, real dry fractions), Merlin / RD-180 / 9-Merlin cluster / RL-10 / J-2 / Merlin-Vac classes, GEM-40 SRB, Black Brant sounding motor, RCS quad, monoprop, pod (Mercury), capsule (Dragon, heat shield), hab + airlock, cupola, drone ring, decouplers, interstages (enclose the engine), nose, fairing (procedural shell), docks, radial separator, delta / grid fins, struts, drogue + reefed main chutes (1 / 2 / 4 × 35 m), legs, solar (shadow-aware), batteries.
- Craft = parts tree JSON (localStorage `fmttm.craft.current.v1`, saves `fmttm.crafts.v1`). compileCraft → chunks (separable pieces) + stages. Vessel: 3D CoM, principal inertia (parallel axis), Euler with ext torque, power needed for SAS, uncrewed G limit 15 / crewed 9 (+1 per strut, max +6).
- Drag: nose-first 0.35 / blunt 0.8, tail-first heat shield 1.3 / base 1.0, crossflow sin²α, chutes fill over 2 s / 6 s (reefing), cut at touchdown.
- Hangar: F at the console on the VAB floor (fast travel 3). Craft stands 1:1 on the launcher platform. One canvas panel: PC on the left of the screen (free cursor, right-drag look, WASD fly), VR on the left controller with a right-hand ray. LAUNCH rolls out to your pad; the crew arm swings to the gantry level of the hatch (gates close the other levels).
- Multiplayer v2 (`NET_PROTO` 2): craft JSON on hello / launch, compiled on the other side; packets carry CoM, attached chunks, burning engines (flames per engine), other pad's crew arm follows their craft.
- Tested headless: Falcon 206 × 194 km (max-Q 45 kPa), Atlas 200 × 193 km (liftoff 1.6 G, max-Q 42 kPa), sounding hop 27 km, chutes ~1.7 G, touchdown 2.3 m/s; editor by real mouse clicks (panel, nodes, radial ×4, delete subtree, launch); multiplayer remote error 0.1-0.2 m, remote arm + flames.

### Player character (done; in-game check needed)
- `assets/cooper.glb` (282 KB): "Cooper" by Julien Hondaa, CC BY-SA 4.0 (credit on the start screen; adaptation shared under the same license). Grey, auto-rigged (19 joints, identity bind rotations) by `tools/make_avatar.py` from the user's file.
- Motion: the user's baked Mixamo locomotion `assets/mocap.json` (copy of cqc/models/anim/mocap.json, built by tools/bake_mocap.mjs) (8 directions x walk / run / sprint + idle), blended by real speed and direction, phase advanced by stride so feet do not slide; two-bone leg IK to the clip ankles + knee poles. The rifle low-ready lean is eased to an upright walk (swing-twist: lean x0.35-0.6, facing kept).
- Head from the head pose; VR hands by arm IK (0 cm error tested); PC arms swing against the legs; a lower head (VR crouch) drops the hips up to 0.5 m. Body yaw follows the head when moving or past ~50 degrees.
- Tested headless: all gaits + crouch + hands screenshots; multiplayer avatar 0.1 m from the other player. No protocol change (NET_PROTO 2).

### Terrain relief + phone version (done; in-game check needed)
- User: no trees (removed; never add scatter unasked). Terrain flat only at the complex, then gentle hills: `hills()` two fbm bands (4 km, 1.2 km) up to ~130 m, land only, shore-tapered, rising from the levelled footprint to full size ~4 km out. Measured slopes: mean 1.8 deg, max ~10 deg.
- Phones / tablets (`MOBILE` = coarse pointer, or `?mobile`): left thumb stick (rim = run), right thumb drag look, pinch zoom in flight, per-mode buttons that call `keyAction` (one input path for keys and touch). Hangar: panel 2x size, tap buttons, drag to scroll, chips drag, tap the 3D view to place; stick moves right. Pixel ratio 1.5, fullscreen + landscape on Play, VR button hidden without WebXR.
- `NET_PROTO` 3: device 'phone' in hello / packets (phones join PC / VR games the same way). Tested headless on an emulated Pixel 7 (touch events): walk, look, buttons, travel, board, hangar tap / scroll; multiplayer, editor mouse test, no page errors.
