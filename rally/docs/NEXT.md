# Next work (self-prompt)

Run after / beside the visual rebuild (workflow "rally-realism-restart"). Each item: implement, test
headless or in Node, report honestly, tick docs/PLAN.md.

1. **Physics validation and tuning** (Node only, no browser): autopilot full-stage runs for every
   surface (gravel, asphalt, mud, snow, ice, sand), drivetrain (AWD / RWD / FWD) and modifier extreme
   (flat, alpine, jumps 1, sharpness 1). Measure 0-100, top speed, braking 100-0, steady-state lateral
   g per surface, stability over jumps (airborne, landing), rollovers, reset. Tune to real R5 numbers
   (0-100 about 4 s on tarmac, 4.5-5 s gravel; 1.0 g+ tarmac, 0.7 g gravel, 0.4 g snow; braking 100-0
   about 36 m tarmac). Remove per-step allocations. Breakable roadside objects (marker posts, hay
   bales, stage arrows). Deterministic test scripts in tools/tests/.
   Done: `node tools/tests/physics.mjs [suites] [--quick] [--jobs N] [--json f]`. AWD asphalt 0-100
   4.4 s, gravel 5.1 s, top ~197 km/h; 100-0 asphalt 35 m threshold / 42 m locked, gravel 55 m;
   skidpad 1.03 g asphalt, 0.74 gravel, 0.43 snow; no rest jitter, slopes hold / slide by grip, jumps
   and rollovers stable; props (PROP table, veh.props / chunk obstacles t >= 2) break. Left open:
   - **Road generator self-crossings** (src/gen/road.js): 5 of 60 12 km stages cross themselves
     (1977 mountain s 5156 / 6608 with 55 m height step, 3 forest / snow / tarmac s 7584 / 9252,
     31337 forest s 3776 / 7322); the terrain then walls the road. Needs a crossing rejection in the
     road generator (GEN_VERSION bump). The test lists them in its `roads` suite.
   - Remaining allocation is V8 number boxing (~2 KB/step flat, more on terrain cache misses inside
     terrain.js noise); no object or vector is created in step().
2. **VR**: grab the steering wheel with both grips (hands drive the wheel angle), seated recentre,
   world-space dash HUD and pacenote board, haptics per surface / impacts, comfort (horizon lock
   option, vignette on big jolts), 72 / 90 Hz, foveation, IWER emulator test.
3. **Multiplayer**: host-authoritative countdown with a shared start time, finish times checked by
   the host, results board, late join, ghost cars with the real car model, co-driver seat with live
   pacenotes, version / stage-code handshake. Two-page headless test with a local PeerJS broker.
   Done (src/net/: net.js, clock.js, interp.js, verify.js, board.js; main.js calls net.phases /
   net.key / net.tick / net.applyDriver). Host starts each run (Enter, pad Start, A); the start is a
   time on the host's clock, clients sync to it by ping (min-RTT NTP style), all cars leave together.
   Stage time = shared clock - start + reset penalties; the host accepts a finish only if the pose
   track it received makes it possible (teleport, early start, impossible time, back-dated stamps
   refused; missing reset penalties added). Board: lobby roster + results (DOM; canvas panel mesh
   in the VR rig). Late join spectates (rides a car on the stage) until the next start. Handshake
   refuses protocol / generator / stage-profile mismatch and unknown rooms with a clear message.
   Disconnects: pagehide goodbye, 8 s timeout (30 s while loading), client reconnects 6 times, then
   solo. Ghosts: real car model + name tag, Hermite with velocity, adaptive ~80-100 ms delay, poses
   on a second unordered channel. Co-driver rides the driver's car (other seat), sees the next notes
   with distances on the board and calls them to the driver (E / Space / A). `?broker=host:port`
   (own `npx peerjs --port N`), `&ice=none` on a LAN. Tests: `node tools/tests/net/unit.mjs` (Node),
   `node tools/tests/net/mp.cjs` (broker + 5 harness pages, ~160 s, 28 checks: GO spread ~20-25 ms
   with a 7 s skewed, lagged client; ghost p95 error ~5 cm at 30 m/s), `tools/tests/net/game-smoke.cjs`
   (real game page hosting). Left open: not tried on two real devices / over the internet (TURN);
   VR board not seen in a headset; pacenotes and calls still use speech synthesis, not the recorded
   co-driver samples in assets/audio/codriver; star topology (host relays poses), max 8 players.
4. **Weather and biomes pass**: every biome x weather screenshot-checked against the visual standard.
5. **Performance**: Quest budget (tris, draws, texture memory), KTX2 if a tool is available,
   profiler numbers recorded in docs/PERF.md.
6. **Shipping pieces**: credits screen (all CC-BY lines, NC flagged), approved-seed list in the
   menu, determinism test (same stage code -> identical chunk hashes), autorun stage test,
   pause menu, restart / reset, settings saved.
   Done (src/ui/: panel.js, settings.js, credits.js, seeds.js, pause.js; small hooks in main.js and
   APPROVED in src/gen/world.js). Credits are parsed at runtime from docs/ASSETS.md (sections named
   "Credits" or CC-BY), NC lines flagged "dev only", plus CC0 sources and software licences. Approved
   stages list in the menu (click loads the code into every control; other GEN_VERSION greyed).
   Settings (quality, km/h / mph, camera, volume, spoken pacenotes) in localStorage `rally.settings.v1`.
   Pause: Esc / pad Menu / on-screen button; solo freezes physics, clock, audio and speech; resume,
   restart stage, reset to road (+5 s), settings, quit to menu (reloads the page without autostart).
   `?autopilot[=k]` makes src/car/autopilot.js drive the run. Tests: `node tools/tests/determinism.mjs`
   (31 checks, ~5 s: same code -> identical road + chunk terrain / road / vegetation hashes in two
   build orders, other seed differs, each modifier changes only its part, no Math.random) and
   `node tools/tests/autorun.cjs [--secs N] [--extra "&biome=snow"]` (menu checks + real page with
   autopilot; ~7 min for 8 s of game time in SwiftShader). Left open: no pause in the headset (no
   in-world panel; Esc ignored while presenting); restart does not rebuild props broken on the run;
   speech volume does not follow the volume slider; autorun covers seconds, not a full stage
   (Node physics.mjs covers full stages).
7. **Pull every other asset the game needs from the internet** (CC0 first, CC-BY with credits):
   recorded engine / turbo / anti-lag / gearbox / gravel / tarmac / skid / impact / rain / wind /
   forest ambience / spectator crowd sounds, co-driver voice samples; rigged characters (driver and
   co-driver with helmets for the cockpit, spectators and marshals along the stage, animated); stage
   props (start / finish arch, timing boards, stage arrows, marker posts, hay bales, tape, flags,
   spectator cars, service area); road signs; HDRIs per biome and time of day; anything else that
   would make a real rally stage feel complete.
