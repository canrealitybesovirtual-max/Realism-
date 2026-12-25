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
   - Verification pass (adversarial, Node): fixed a fast tree hit slipping sideways through the trunk
     above ~120 km/h (inside-footprint push-out + one inelastic impulse; `crash` suite, <= 14 cm
     penetration to 200 km/h), the auto box cascading 5th -> 1st under hard braking and locking the
     wheels with engine braking (downshift refused if the road speed would over-rev the lower gear),
     a 4 kg marker post / tape / arrow board stopping the car below ~30 km/h (rigid props now snap when
     they cannot stop the car), manual shifts into reverse at speed or past the limiter (`gearbox`
     suite). Still all R5 targets with the car agent's new geometry (wheelbase 2.477, track 1.575).
     Stage airtime no longer counts time on the roof; the 'ice road' row was the snow biome default
     (now 'snow road' in the forest). Only the mountain stage fails, all its resets at the generator
     crossings. Two trees hit in the same step each take a full impulse (over-bounce; rare).
2. **VR**: grab the steering wheel with both grips (hands drive the wheel angle), seated recentre,
   world-space dash HUD and pacenote board, haptics per surface / impacts, comfort (horizon lock
   option, vignette on big jolts), 72 / 90 Hz, foveation, IWER emulator test.
   Done (src/xr/vr.js, src/xr/wheel.js, src/input.js; tests `node tools/tests/vr.mjs` in Node and
   `node tools/tests/vr-iwer.cjs` in headless Chromium with the IWER emulator, `?emulate`):
   - Wheel: squeeze a grip within 8.5 cm of the rim (one or both hands). One hand: its angle round
     the hub. Two hands: the angle of the line between them (a hub / recentre error does not bias
     it). Re-anchors on grab / release (no jumps), hands slip past the 2.4 rad lock (haptic tick),
     a hand pulled 26 cm off the rim lets go. Fixed ratio: wheel 2.4 rad = full road lock at every
     speed (divides out vehicle.js's speed reduction, `speedFactor`; keep them in step). Released,
     it self-centres (caster) then hands steering back to the left stick. Gloves sit on the rim.
   - Seated recentre: right stick click / Home, automatic at session start, at every countdown
     and after the system recentre ('reset' event). Seat group between rig and camera.
   - Dash HUD (canvas plane on the car, centre of the dash, no depth test): speed, gear, rpm
     bar, time, progress, best, pacenote and messages. DOM HUD skipped in XR.
   - Haptics (hapticActuators[0].pulse, vibrationActuator fallback): surface rumble by surface and
     speed through the rim hands, suspension hits, tyre scrub, impacts, gear shifts, grab, lock.
   - Comfort: horizon lock (drops car roll, keeps heading / pitch; menu + left stick click / J),
     jolt vignette (smoothed acceleration, roll / pitch rate, impacts; menu toggle). Saved in
     localStorage rally.vr.
   - 72 Hz Quest profile / 90 Hz PC (nearest offered), foveation from quality.js, raised by 0.15
     while frames are late, lowered back after 10 s on time. Session requested inside the click
     (it was requested after seconds of loading, which browsers refuse); "Enter VR" button
     fallback.
   IWER run (emulated Quest 3, SwiftShader, `?emulate&fb=0.3`, ~0.4 fps): session from the menu
   key press, 72 Hz picked of [72, 80, 90, 120], foveation 0.6, head re-seated at the eye, both
   controllers grab the GLB car's rim (radius measured 0.161 m), turned 0.9 rad -> wheel 0.88,
   input 0.37, road wheels 0.21 rad left, gloves + dash HUD drawn (screenshot checked), rumble /
   grab / gear pulses, impact vignette, release self-centres, stick click recentres. All pass.
   Note: IWER keeps one session rAF callback, so tests must not call session.requestAnimationFrame.
   Left open: real headset test (grip reach, glove look, rumble strength, HUD place against the
   new cockpit model: it reads car.sw / car.eye, falls back to the old dimensions), hand-tracking
   grab (pinch), grabbable handbrake / shifter, steering-torque feel through haptics.
3. **Multiplayer**: host-authoritative countdown with a shared start time, finish times checked by
   the host, results board, late join, ghost cars with the real car model, co-driver seat with live
   pacenotes, version / stage-code handshake. Two-page headless test with a local PeerJS broker.
   Done (src/net/: net.js, clock.js, interp.js, verify.js, board.js; main.js calls net.phases /
   net.key / net.tick / net.applyDriver). Host starts each run (Enter, A; Esc / pad Start stay the pause menu); the start is a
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
   Verification pass (adversarial): stage times were 1.5 frames long (finish stamped with the
   frame time, not the time the position was simulated to; the car released a frame after the
   start): a 30 fps player lost ~32 ms to a 90 fps one; now the crossing uses the simulation time
   and the car leaves on the frame nearest the start (Node: mean error ~0 at 15-90 fps, max half a
   frame). The shared clock no longer slews during a run (a correction moved the stage time); it
   converges at 25 ms per ping elsewhere. A finish claimed up to ~0.8 s early was accepted: the
   host now waits 0.6 s and compares with the crossing interpolated from the reports after it
   (reports sorted, the pose channel is unordered; a reset after the line costs nothing). The host
   no longer starts the race on Esc (it opened nothing else: the pause menu was unreachable in the
   lobby). Multiplayer frame cap 0.1 s (physics kept real time down to 10 fps). After giving up on
   the host a client starts a solo run (also once loading ends) and Enter gives another. Co-driver
   keeps the board at GO (VR has no key to show it); board moved under the menu button; ghost car
   sync guarded; close() says goodbye. Not fixed: ghost car paint geometry not freed on drop; the
   ghost uses the default car, not the other player's choice; a seed with ':' races the part before
   it (stage code format).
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
   autorun covers seconds, not a full stage (Node physics.mjs covers full stages).
   Verification pass (adversarial): in multiplayer, Enter / pad A on a pause-menu button also went
   to net.key (the host started the race, the co-driver called a note): menu input now never reaches
   net.key. Pause opened with the focus on Restart (a stray Enter / pad A restarted the stage): Resume
   has it now. The ☰ button kept the focus after a click, so Space (handbrake) reopened the menu:
   it blurs itself. Settings opened from the pause menu drew behind it once the settings panel had
   been opened in the start menu (same z-index, earlier in the DOM): a panel moves last on open.
   Credits listed processing notes ("Owner downloads, processed ... credits above") and a concept
   image nothing ships from: skipped. Spoken pacenotes and co-driver calls follow the volume setting;
   restart drops queued speech. determinism.mjs: trees now also bakes canopy shade into the ground
   (chunk.js AO), so the trees rows check terrain geometry / materials / other channels unchanged;
   rows whose value equals a --code base, the asphalt row on a tarmac base and the desert's fixed
   tree density are skipped (the tool gave false failures with --code). Help text: pad Start is the
   pause menu, not the host start. Not done: gamepad and pause still untested on a real pad.
7. **Pull every other asset the game needs from the internet** (CC0 first, CC-BY with credits):
   recorded engine / turbo / anti-lag / gearbox / gravel / tarmac / skid / impact / rain / wind /
   forest ambience sounds, co-driver voice samples; rigged characters (driver and
   co-driver with helmets for the cockpit, animated); stage
   props (start / finish arch, timing boards, stage arrows, marker posts, hay bales, tape, flags,
   parked cars, service area); road signs; HDRIs per biome and time of day; anything else that
   would make a real rally stage feel complete.

## Owner feedback, Dec 5 (first Quest drive) — work list
Grouped into packages; each is implemented, tested headless / in Node, then ticked here.

**A. VR body and crew**
- A1 Remove the AI-made gloves; VR uses the driver character's own arms (IK hands on the rim while
  gripping, the hands follow the controllers when off the wheel).
  Done: glove meshes deleted (src/xr/vr.js). vr.crewHands() gives the crew per hand: on the rim where
  the controller holds it, on a lever knob, or free on the controller (palm centre, grip-space axes);
  src/car/carModel.js blends each hand between targets (0.16 s) and the driver's two-bone IK reaches
  them (clamped to arm length). Owner check in the headset: free-hand wrist orientation (grip-space axes).
- A2 Joystick steering in VR: the arms animate on the wheel again (IK follows the wheel angle).
  Done: once the stick steers, idle (not squeezing) hands go back to 9 and 3 on the turning rim (A8: now
  until the controller is clearly away from the rim); the animated right hand also flicks the shift lever and holds the
  handbrake.
- A3 Leaning fully back never shows the inside of the driver's body (hide / clip head, neck and torso
  near the eye; push the body back with the head).
  Done: the camera's own body gets a 0.2 m view clip around the eye (fragment discard in the driver's
  material, cockpit view and VR; the shadow keeps the head) plus the hidden head; in VR the spine leans
  with the head (clamped: 5 cm back, 22 cm forward, 16 cm sideways; the head keeps its direction). The
  clip pose was sitting ~10 cm inside the seat back: the body now sits 12 cm forward with the torso
  reclined into the seat, eyes still on the car's eye point. The model's arms are short for a real
  rally wheel: scaled 1.18 at the shoulder, and a hand target beyond reach (top of the rim) brings the
  shoulders toward it.
- A4 Feet press gas, brake and clutch (pedal IK + pedal meshes move).
  Done: src/car/controls.js cuts the Fabia's three floor-hinged pedals, handbrake and shift lever out
  of the interior mesh (shared vertex buffers, 5 small draw calls) onto pivots; pedals follow throttle /
  brake / clutch (auto clutch open = left foot down). Leg IK: right foot gas <-> brake (lifts between),
  left foot footrest / clutch, left-foot braking with both pedals down. The model's legs are short for
  its torso: scaled 1.12 at the hip so the feet reach the real pedal box. rallycar (NC, dev) keeps its
  baked driver: no moving pedals.
- A5 Co-driver sits properly in the seat (head is through the roof now, posture awkward).
  Done: hips on the (lower) co-driver cushion, 5 cm further forward, torso reclined (the helmet was in
  the main hoop / roof liner), book follows the hands, feet flat on the footwell floor by leg IK.
- A7 Quest feedback round 2 (body floats backwards while driving; arms / legs twisted; inside of the body
  when sitting fully back).
  Done: the floating was the legs: the pedal targets were read from the pedal pivots' world matrices,
  which car.sync() had not refreshed (it updates the model group only), so they were last frame's: the
  feet trailed the car by speed x frame time (0.4 m at 100 km/h / 72 Hz, more at lower frame rates) and
  the legs stretched back out of the footwell. Fixed (carModel.js pedal()); the hips never moved (driver
  root rigidly under the car root, crew.update after car.sync and the rig). Limbs: hinge IK
  (src/people/ik.js limbIK: each bone's full frame from its bind axis + the bend plane, so elbows / knees
  only bend about their own hinge; elbows down / out, knees up toward the dash; joints never lock straight),
  forearm twist bones (driver.js addTwistBones) take the hand's roll, wrist bend clamped (72 deg), shoulder
  rolls forward for a far reach, feet aligned to the pedal face (sole on the pad), free VR hands open their
  fingers with the grip button. The uniform bone scale (thick arms, big hands) is replaced by lengthening in
  the bind pose (arms 1.22, legs 1.2: human lengths). Animated (stick / desktop) hands shuffle on the rim past
  ~70 deg so the arms never cross in front of the eyes. First person: the body's double-sided suit is
  drawn front faces only, the spine follows a lean back 14 cm (was 5), and the view clip grows by however far
  the head leaves the body. Test: `node tools/tests/crew.cjs [--shots dir]` (tools/tests/crew.html bench:
  hips 0.0 mm off the seat at 113 km/h, braking, cornering at 72 Hz and 30 fps; feet on the pads; VR head
  +-15 / -30 cm; shuffle at full lock). vr-iwer.cjs skips the new pre-stage and checks hips / feet while driving.
  Left open (headset): free-hand wrist orientation vs the controller, glove look (the model's mitten-like
  gloves are its own), how far a real lean back goes before the seat wing fills the view.
- A8 Quest feedback round 3 (hands left the wheel too soon; mitten hands; no getting-in animation).
  Done: (1) the 1.5 s stick timer is gone: a hand not gripping the rim / a lever stays on the wheel animation
  (on the turning rim, shuffling) until its controller is more than 25 cm from where that animated hand is on the
  rim (crew.animP, every frame), back inside 18 cm; the hand blends 0.2 s both ways (carModel HAND_BLEND).
  (2) Rigged five-finger glove hands (WebXR Input Profiles generic-hand, MIT; src/people/hands.js, docs/ASSETS.md):
  the mitten hand bone is scaled to nothing and a glove hand sits on each wrist (driver.js gloves). Fingers: round
  the rim with the thumb along it on the wheel, a fist with the thumb over on the gear lever / handbrake (also the
  animated shift / handbrake hand), on a free VR hand the trigger curls the index, the grip the other three, the
  thumb goes down when a face button / stick / thumb rest is touched; Quest hand tracking (XRHand joints, read in
  vr.js preInput) drives every finger joint (relative rotations over the glove's own bone lengths). Racing-glove
  colours by vertex colour (blue back, dark suede palm and pads, black cuff). Test sheet tools/tests/hands.html.
  (3) First-person getting in (src/ui/entry.js, phase 'entry' between the pre-stage and the countdown, desktop and
  VR): walk to the door 0.7 s while it opens (latch click), duck under the roof and slide over the side bolster into
  the eye point 2.5 s (smootherstep along a Catmull-Rom path; desktop pitches down for the duck, VR keeps the horizon
  level and blends the car's pitch / roll in over the last quarter), edges fade to black in VR while the view moves
  fast (forced vignette, even with the comfort vignette off), door shuts 0.5 s with a thump (recorded panel hit
  slowed + synthesised thud + latch, audio.door), the driver appears and the hands reach from the lap to the wheel,
  then the countdown. Any key / click / pad or controller button skips to the seat. The door: the Fabia GLB has no
  door node, so src/car/controls.js buildDoor tags the door's components inside its side outline (paint, body, glass,
  door card; the cage's door bars and the mirror housing stay) and turns them about the hinge in the vertex shader
  (no extra draw calls, the Quest cockpit masks still match). The upper window frame and the door glass swing with
  the door now: the outboard limit follows the side glass's tumblehome above the waist, and the exterior trim (whose
  window frame is one piece with the roof rail) is cut along the door outline triangle by triangle, shared vertices
  duplicated, so the opening leaves a clean gap (same triangle order: the masks still match). The co-driver has the
  same glove hands: fingers under the book, thumb across the page (glove rolled about the fingers off the clip's
  palms-down hold), and a corner / crest / jump call lifts an index off the book for 0.7 s (codriver.gesture(),
  Pacenotes.onCall). Owner checks in the headset: the 25 cm hand rule, glove size /
  wrist fit, finger poses on the Touch controller, hand tracking, entry comfort.
- A6 "More sensible play" in VR: seat / height calibration, comfort defaults, menus usable in the headset.
  Done: recentre already calibrates the eye; right stick up / down (car standing) adjusts seat height
  +-15 cm, saved. Hold Y 0.6 s = pause; in the headset the pause menu is an in-world panel
  (src/xr/vrpanel.js: laser + trigger; resume, restart, reset, recentre, seat height, horizon,
  vignette, gear-lever pattern, quit); a Y tap still resets to the road (on release).
  Left open: snap-turn / teleport style comfort options do not apply (seated).
  Seat fore / aft (seatZ) now has controls: right stick left / right standing still in the cockpit view (right stick
  X orbits the chase camera, and snap-turns while walking round the car: no seat change there), the VR pause panel
  (Seat fore / aft back / fwd), the settings' VR tab (VR seat height and fore / aft, the same values as rally.vr seatY /
  seatZ, mirrored both ways) and the pre-stage bar (Seat button: height and fore / aft sliders; desktop eye, or the VR
  offset in the headset).

**B. Cockpit controls**
- B1 Handbrake lever works: animated by input; grabbable in VR (pull = handbrake).
  Done: the lever follows veh.in.handbrake; in VR squeeze within 9 cm of the knob and pull back
  (11 cm = full) -> input.vrHandbrake; the haptic tick at full pull.
- B2 Sequential shifter works: push forward / pull back to shift (input animates it; grabbable in VR).
  Done: keyboard / pad / button shifts flick the lever (manual box only) and the animated right hand
  goes to it; in VR grab the knob and throw it 3.5 cm (pull back = upshift, push = downshift, re-arms
  in the middle). The pattern is an option (VR panel 'Gear lever', saved in rally.vr seqPull).
  The pattern is also in the main settings panel (Controls tab, 'Sequential gear lever'; one setting shared with the
  VR panel through rally.vr seqPull; the animated lever follows it at once).
- B3 Mirrors show the road behind (cheap render target, lower rate on Quest).
  Done: src/render/mirrors.js, second version: the glasses reflect per pixel and per eye (what a mirror shows moves with
  the head and stands at its true depth in the headset). Two pictures are looked up along the reflected ray: the world
  behind (one rear camera, one pass for all glasses, every 3rd frame on Quest, every 8th outside the car, 1024 x 256 fitted
  to what the glasses show, with depth) and the car itself (a small picture per mirror: lining, cage and tail window in the
  rear-view mirror, the flank in the door mirrors), redrawn only when it has changed. The main view's shadow maps and near
  vegetation follow the driver's head, so the mirrors have their own: one shadow map round the car and the road behind it
  (look.js placeRear, drawn again every 8 m) and the verge's grass, bushes, saplings, rocks and logs (vegpool.js rear, sorted every 4 m); the
  impostor tier draws every tree out to the end of what is streamed behind the car (~200 m), the horizon canopy behind them.
  The glasses are set for the headset's own seat setting (height, fore / aft). Glass and bodies:
  src/car/mirrorbody.js (door glasses on the housings' own rims, a rear-view mirror on an arm; also in the garage and on
  other players' cars). Per car CARS[id].mirrors in src/car/carModel.js: the place, the way
  the glass is set (aim) and its curvature (convex; the passenger's is wider). Crew: not in the glasses. The night picture is
  dark because the road behind the car is (the main camera looking back shows the same); the brake lamps redden it (since their lobe is as narrow as a real lens's, only just).
  tools/tests/mirror.cjs measures the glass against a true reflection (aim: under 0.3 degrees), the cost, and that no shader
  program compiles on the way. Left open: Quest frame time (owner check; if the glasses are too dear, cut the 64 steps of the
  search in mirrors.js to 32).
- B4 Dash screen (speed / gear / pacenote) is too big: smaller, placed like a real rally display.
  Done: the VR dash display is 18 x 7 cm (was 32 x 15) on top of the dash right of the rim, angled at
  the eye; laid out like a motorsport display (shift lights, speed | gear | stage time, call strip
  along the bottom), 1024 px wide canvas with mipmaps (crisp at arm's length); speed in the HUD units
  setting (km/h / mph). The real car's own displays (shift lights, gear) stay live as before.

**C. Audio**
- C1 Missing engine sounds: complete engine layers (on / off load by rpm), turbo, anti-lag bangs,
  gearbox whine, shift clunk, backfire, transmission, interior vs exterior mix.
  Done (src/fx/audio.js, tools/build_audio.py): audit: on-load loops, interior loops, gear select and
  two backfires played; antilag_bangs, backfire_reverb, the turbo take were unused; no off-load, whine
  or rattle. Now: five overrun loops (engine/rally_off_*, derived from the same on-load windows by
  build_audio.py overrun(): uneven / skipped firings, low-end and high cut, intake hiss; seamless)
  crossfaded by rpm and by a smoothed load (equal power); lagged boost model (bigger turbo = slower,
  anti-lag holds it) driving the whistle and intake rush; blow-off on lift without anti-lag; with
  anti-lag (upgrade) bangs on lift and overrun crackle; ignition-cut pops on fast upshifts; straight-
  cut final-drive / gearbox whine by road speed and gear, louder on load and overrun; idle gear rattle
  gated at the firing frequency; shift = recorded select + dog-ring thump. Interior: engine bus gets a
  +5 dB body boom, everything high-cut; exterior louder exhaust events. Settings engine / effects
  sliders applied (audio.mix: engine and effects buses). No new CC0 recordings could be fetched from
  here (freesound search needs a login / API key): whine, rattle, turbo and blow-off are synthesised
  (docs/ASSETS.md). Tested: scripted vehicle in Chromium (load crossfade, boost, whine pitch, rattle at
  idle, blow-off, anti-lag boost hold, bangs, bus mix); in-game no errors. Left open: owner listening
  test of levels in the headset (whine / turbo / rattle volumes are first guesses).
  Done (recordings, Dec 5): turbo whistle loop + spool-down whistle from the owner's freesound 496171
  (CC0) and a straight-cut whine loop from freesound 275805 (CC BY 3.0), pitched at runtime and blended
  over the synth (tools/build_audio.py modes tone / hpclip). Still synth: blow-off (the Commons HKS BOV
  file, CC BY 3.0, was rate-limited from here; see docs/ASSETS.md), gear rattle. Levels to check in the headset.
  Fixed (Dec 5, owner: "tapping motor noise, sounds like a bad loop"): cause: the engine was 0.8-1.3 s loops
  (idle = the "1330" loop slowed to 0.71: a 1.44 s pattern, envelope autocorrelation 0.99 at 1.44 s; 5000 rpm
  0.65 at 1.44 s; overrun 4000 0.89 at 0.78 s from the baked overrun() skip pattern), seams with steps up to
  9.6x the largest normal sample step (interior_3100, rally_ext_4000, rally_off_4000: a tick every loop),
  and the idle rattle was noise gated by a square wave. Now: AudioWorklet grain players (src/fx/engine-
  grains.js) over pools of real takes with every firing cycle marked (tools/build_audio.py GRAIN_POOLS): random
  runs of 3-9 cycles near the wanted rpm, joined at cycle starts with a one-cycle power-matched crossfade (at
  most 2 runs sounding), per-cycle level spread and weak firings drawn at runtime, slow pitch / level drift
  < 0.5 %; real overrun (owner dyno 496171 lift-off + an 814880 lift), a real rally idle (sim idle 950 maps
  to the take's ~1700 rpm pitch region: sound rpm compressed below 2600), the cabin layer as grains too,
  rattle as random ticks on the idle firing pulses. Measured (offline Chromium render, steady holds 8 s):
  envelope autocorrelation 0.09-0.15 everywhere (noise level), level at joins within 0.25 dB, no step above
  normal at joins. Old loops kept only as the no-AudioWorklet fallback; rally_off_* deleted. Left open:
  owner listening test (levels of on / off / idle / rattle).
  Done (Dec 5, owner: "the audio is pretty bad in game", four free recordings; docs/ASSETS.md "Owner recordings,
  second pass"): engine pools rebuilt from the full-quality WAVs (814880, more pulls / a launch / lifts, on-load
  1700-7150 rpm), a fifth pool grains_exh (the WRX 273334 tailpipe, outside only, idle burble and revs to ~3300
  rpm) and WRX free-rev decays as low-rpm overrun burble; real pops and launch-control crackle banks from 814880
  (random take, never the same twice); stone hits cut at their onsets; tyre roll by wheel speed and load per
  surface (snow softer, mud duller), slip layers (gravel spray 336787, mud squelch, tarmac squeal), a gravel
  launch one-shot; body booms on bumps / landings and gear clunks on their own bus; outside: distance, air
  absorption, pan and doppler from the camera, recorded wind with speed; master limiter; Quest: 32 kHz context.
  Start clock beeps recorded (385928). 336787 has no beeps (a voice counting), so they are not from it.
  Verified by offline Chromium renders of a scripted drive (scratchpad audio2/render_cockpit.wav,
  render_chase.wav): no clipping (peak 0.49 / 0.57, limiter idle), spectral self-similarity 0.02-0.06 and
  envelope autocorrelation 0.09-0.13 on 5-7 s held sections (no loop), on-load ~-19 dBFS, overrun 5-6 dB
  under it. Left open: owner listening test in the headset (stone density, exhaust layer level, overrun level).
  Fixed (Dec 5, third pass; owner: "a glitchy high-pitched Honda Civic, anti-lag, blow-off and turbo not loud"):
  causes: pitch was right (render's strongest line = rpm/30 within 1 % frame by frame, pool labels confirmed by
  the firing line dominating at label/30 in every window), but (1) the on / off pools mixed windows of very
  different timbre (launch-control crackle, a close pass, the dyno's turbo hiss: 2-5 kHz from -10 to -37 dB per
  window) and the player joined random 3-9-cycle runs of any window every ~50 ms: a hissy granular buzz (spectral
  flux p99 10-12 dB); (2) the dyno lift below 4750 rpm has its 2nd harmonic 6 dB over the firing line (an octave
  jump on every lift); (3) the cabin pool (to 4240 rpm) was pitched up to 1.8x at 7600 rpm; (4) no low end:
  sub-harmonics (orders 1, 0.5) at -29 / -41 dB, none of the deep 4-cylinder beat; (5) anti-lag bangs only with
  the upgrade, and bangs / pops / turbo / blow-off at or under the engine level (bang peaks +0 dB over it inside),
  the whistle at 11 kHz behind the cabin's 3.5 kHz low-pass. Now: build_audio.py tone-matches every pool window
  to the pool's darker windows (zero-phase 1/3-octave EQ above 250 Hz) and keeps only the dyno's top (5830 ->
  4750); engine-grains.js keeps one window per stretch, continues through the recording while its rpm is within
  3 %, jumps 4 cycles (same cylinder) inside it, 8-20-cycle runs, 2-cycle crossfades, smoothed choice rpm, 1.3x
  resample cap (the cabin layer fades out beyond it), and a phase-locked sub-harmonic output (half / quarter firing
  frequency); audio.js: low shelf + body peak, -7 dB at 3.2 kHz, parallel raspy soft clip, the WRX tailpipe as a
  low-passed body layer at every rpm, parallel compression, boomier / more muffled cabin; anti-lag sound on every
  lift (R5 cars all run it; the upgrade adds more), denser crackle, bangs on a soft-clipped bus; dump-valve
  flutter; louder whistle / whoosh on their own bus (open inside); limiter -3 dB, 1 ms / 60 ms, then a safety
  soft clip. Measured (same scripted drive, scratchpad audio3/): spectral flux p99 10.3 / 12.2 -> 5.2 / 5.3 dB
  (cockpit / chase), power centroid 315 / 498 -> 202 / 274 Hz (engine), 2-5 kHz share -19 / -18 -> -26 / -25 dB,
  order-1 sub-harmonic -21 / -29 -> -18 / -15 dB under the firing line, bang peaks +0 / +2 -> +6 / +7 dB over the
  engine's peaks, no clipping. Left open: owner listening test (sub level, rasp, whistle level inside).

**D. Settings and assists**
- D1 Adjustable controls: steering sensitivity, linearity, deadzone, speed-sensitive steering, return
  speed (joystick steering is too sharp), pedal curves.
  Done: src/input.js shapes keys / pad sticks (deadzone, sensitivity, linearity curve, less lock at
  speed, slew-limited steering rate and return rate: a flicked stick turns like a hand on a wheel) and
  throttle / brake curves; the VR thumbstick has its own set (defaults softer: curve 1.8, 2 lock/s);
  the VR wheel stays direct. Clutch pedal: Left Shift / pad LB. Settings tabs Controls and VR.
- D2 POV adjust: seat height / forward / back, FOV (desktop), camera shake.
  Done: src/view.js (desktop cockpit / chase / bonnet, allocation-free): FOV, camera shake (sprung head
  offset from body acceleration + surface vibration, never in VR), chase distance / height; seat height
  and fore-aft move car.eye, so the VR rig gets them too. Settings tab View.
- D3 Assists: traction control, ABS, braking assist / timed corner braking (brakes for the next
  corner at the right point), stability assist, auto clutch, all with levels.
  Done: src/car/assists.js inside vehicle.step at 240 Hz, no allocations; Off / Low / High each. TC =
  model-based torque limit trimmed by driven-wheel slip vs the tyre's Pacejka peak; ABS = per-wheel
  dump / hold / reapply; stability = yaw-rate reference + body slip, brakes outer front / inner rear;
  corner braking = speed profile from road curvature and crests (what the pacenotes are called from) at
  this car's grip, brakes from the braking point, HUD cue (BRAKE / brake in N m + corner speed) and aid
  lamps; manual clutch with stall / restart; auto / manual gears. Auto box no longer shifts up on
  wheelspin (road-speed check: stops gear hunting; launch times equal or better). Tests:
  tools/tests/assists.mjs (ABS stops 9-14 % shorter and steers, TC launches faster on gravel / snow /
  ice, high braking assist takes a pinned-throttle driver through the tightest corner of 3 stages where
  off crashes, ESC holds RWD slip to 15-23 deg vs 80, stall / restart, zero allocations).
  Left open: Low braking assist is a late net; a never-lift driver still goes off on fast tarmac.
  In-headset feel of the defaults (TC / ABS Low on, stick curve) needs the owner.
- D4 Many more settings (graphics, audio mix, HUD, units, pacenote timing, VR comfort).
  Done: one schema in src/ui/settings.js (localStorage), tabbed panel: graphics overrides (shadows,
  view distance, vegetation density, render scale, post, particles: src/quality.js applyOverrides),
  audio mix (master, engine, effects, ambience, co-driver), HUD (show, size, corner, units), co-driver
  call timing (pacenotes leadK), VR comfort (vignette, horizon lock, rumble; mirrored into vr.js's
  'rally.vr'). Left open: engine / effects sliders are passed as audio.mix for src/fx/audio.js (package
  C) to apply; vignette / rumble strength are on/off in vr.js until it reads the levels; sliders are not
  pad-adjustable in the panel (keyboard arrows work).

**E. Menus, map and loading**
- E1 Menu redesign: better graphic design and animations (main, settings, pause, results).
  Done: design tokens as CSS variables in index.html (colours, type scale, radii, motion) shared by
  src/ui/panel.js; main menu rebuilt as two cards (Stage / Car and race) with a header mark, big Drive /
  Drive in VR buttons, collapsible controls help; panels (settings, pause, credits, garage, results) share
  one look: accent strip, icons (inline SVG, panel.js icon()), pill tabs, focus rings; animations are
  transform / opacity only and switch off under prefers-reduced-motion. Keyboard / pad navigation as before
  (panel.js navKeys / padNav). Results screen: src/ui/results.js.
  Pre-race flow (owner, Dec 5: "seed picker in its own screen with the route map, then car selection with
  a rotating car and live customisation"): src/ui/flow.js + flow.css + turntable.js replace the two menu cards
  with Title -> Stage -> Car -> Drive (step indicator, 300 ms slide / fade, reduced-motion aware, arrows / Enter
  / Esc / PgUp PgDn, pad d-pad / A / B / LB RB, right stick turns the car). Stage: seed, random, daily stage
  (UTC date -> seed, biome, weather, length), approved stages, biome tiles, weather, time of day (sun elevation,
  seed azimuth; not synced in multiplayer, not in the stage code), length, every modifier; live route map +
  par time, slow corners, hairpins, climb, surface mix from buildRoad only (~0.1 s, debounced). Car: the GLB on
  a podium (own renderer, physical-sky IBL from makeSky, key light shadow, contact shadow, drift, drag / pinch /
  wheel), car cards, power / torque / weight bars from applySetup, drivetrain, paint colour (tints the works
  livery or solid), finish, rim colour (Fabia), ride height / camber (drawn 2.5x) / pressure / compound live on
  the car, upgrades with Buy, full garage button. Drive: summary with the car snapshot, race / device options,
  Start stage / Start in VR. The turntable is disposed in start() (leaveFlow); paint / finish / rims are applied
  to the stage car (applyLook). Any stage / car URL parameter opens the Drive step (?step= picks one); ?auto skips
  it. Choices saved in localStorage rally.flow.v1.
- E2 Pause button / menu everywhere, including in VR (in-world panel).
  Done: 44 px pause button (icon) top left on desktop / touch, Esc and pad Start; the pause menu now shows
  the stage map with the driven part, and Garage before the start. VR: the in-world panel from A6
  (src/xr/vrpanel.js, hold Y).
- E3 Mini-map in game; full stage map to study during the loading screen (route, pacenotes, elevation).
  Done: src/ui/map.js from the road samples and buildNotes(): loading screen (src/ui/loading.js) and pause
  menu draw route, start / finish, splits (S1 / S2 at thirds, timed and shown on the HUD and results),
  numbered grade 1-3 / hairpin corners, 250 m grid, scale bar, elevation profile with km ticks. Mini-map:
  heading-up canvas bottom right, one cached Path2D redrawn at 10 Hz, nearby slow corners, other drivers
  (multiplayer); M toggles, HUD setting 'Mini-map'.
  Left open: no mini-map in the headset (desktop / DOM only); a dash-mounted VR map needs a canvas texture.
- E4 Faster loading: parallel / streamed asset loads, cache (service worker), shader pre-compile,
  start driving while far chunks still stream, compressed textures; nothing that hurts gameplay.
  Done: measured first (console 'load timings (ms)' per step, loading.js). Headless SwiftShader, Quest
  profile, seed 1977: before 120-168 s from Drive to the countdown, nearly all of it waiting for every
  chunk in view (queued === 0) while the loop drew ~1 frame/s; after 34 s (road 0.2, vegetation 1.2,
  workers 1.2, car in parallel, dressing in parallel, near terrain 31 s). Changes: a fix: the Quest
  texture set (ASSET.q = 'lo', 512 px) and anisotropy were never applied (the line had been swallowed into
  a comment in main.js), so Quest loaded the PC textures; the car GLB and stage dressing load in parallel
  with vegetation / terrain; <link rel=modulepreload> for the boot modules; sw.js caches assets/ and
  vendor/ cache-first (versioned, VERSION bump when an asset changes; code is always from the network,
  ?nosw disables); renderer.compileAsync before the first frame; the start waits only for the chunks
  within ~1.6 chunk sizes of the car (far rings stream during the pre-stage / drive); behind the loading
  screen chunks build with 20 ms per frame and the scene is drawn every 16th frame.
  Left open: compressed textures (KTX2 needs toktx in the asset build); real-Quest timings.

**F. Pre-stage, tuning and progression**
- F1 Pre-stage area: walk around the car (desktop and VR) before the start.
  Done: src/ui/prestage.js, phase 'prestage' between loading and the countdown (solo; ?auto, autopilot and
  multiplayer skip it, ?prestage forces it). Desktop W A S D / arrows + mouse (pointer lock or drag),
  Shift faster, pad sticks; capsule kept out of the car footprint, feet on the stage ground (veh.gc);
  driver's seat empty until you get in; F / Enter / pad A at the driver's door or the Get in button starts
  the countdown; G / pad Y / button opens the garage (changes apply to the car at once). VR: left stick
  walks where the head looks, right stick snap-turns 30 deg, A at the door gets in, hints as notes.
  Owner check in the headset: standing eye height in the 'local' space, walking comfort.
  Left open: the garage is DOM only (not in the headset). Getting in is animated now (A8: door opens, duck in, door shuts).
  Multiplayer: every driver walks round their own car in the lobby (no garage there) and gets in (the same entry
  animation); the roster shows 'walking round the car'. The host's countdown is still host-authoritative: the first
  start arms when the host is in the car and goes as soon as every loaded driver is seated, or 45 s later at the
  latest (?mpseat=ms); Enter / A on the host arms it, a second press starts now. A start while someone is still
  outside seats them at once (main.js mpLobby). ?auto / ?mpauto skip the walk (tests); ?prestage forces it. Test:
  `node tools/tests/net/walk.cjs` (harness pages ?walk, 11 checks) and `tools/tests/net/walk-game.cjs` (the real game page hosting: walk, get in, start; 6 checks).
- F2 Tuning menu: ride height, camber, toe, spring / damper / anti-roll, brake bias, diff lock,
  gear ratios, tyre compound and pressure (compounds behave differently per surface / weather).
  Done (physics): src/car/setup.js TUNABLES with ranges (ride height, springs, bump / rebound, bars,
  camber, toe, brake bias / pressure, diff preload / lock front / rear, centre split / coupling, final
  drive, 5 ratios, pressure) and 6 compounds (gravel soft / hard, tarmac soft / hard, wet, snow studs)
  with per-surface grip / wear / heat; camber optimum depends on the stage's tarmac share, pressure
  trades loose grip against tarmac squirm and carcass stiffness; applySetup writes a per-car copy
  (veh.C / veh.U, vehicle.configure()). Tested: ride height +40 mm, stiffer roll, bias moves the
  locking axle, studs on ice. Left open: the tuning menu UI (package E / F1).
  Done (UI): src/ui/garage.js (main menu Garage button, pre-stage, pause before the start, results):
  Setup tab, a slider for every TUNABLES id grouped like setup.js, ranges from rangeOf() (locked ones say
  which part unlocks them), a live description of what moving it does (lower / higher), header with
  power / torque / weight / compound from applySetup(); Tyres tab: compound cards with grip bars per
  surface, 'Auto' shows what the crew would fit, pressure.
  Done (weather x compound, Dec 5): road conditions in src/car/grip.js, deterministic from seed + weather:
  rain soaks in over the stage (water film from 45-85 % at the start, tau 150-300 s) with seeded puddles
  off the line that aquaplane from ~50 km/h; falling snow settles on gravel / tarmac as a loose layer
  (25-60 % at the start, tau 240-480 s), swept to a thin film on the racing line (inside of corners, two
  wheel tracks); fog = damp (~-6 % tarmac); cold tarmac below 12 C (to -14 %). Per wheel in
  vehicle.surfaceAt / tyreMu, the snow layer uses the compound's snow grip (studs bite), wet gravel gets a
  softer slip curve. The speed profile (autopilot, brake cue, timed braking, par) reads veh.gripNow; HUD
  line shows conditions + grip under the wheels. Compounds: 7 (mud added), realistic anchors (slick on
  gravel 0.66x, studs on tarmac 0.62x, studs on ice 2x, wet tyre +27 % in water, slicks -25 %);
  setup.js forecast() / autoCompound(main, water, snow) / tyreModel() / gripTable() are the one source for
  flow.js (Setup tab: grip-on-this-stage bars), garage.js (Tyres tab: μ per surface in the stage weather),
  turntable (mud look) and the stage car (applySetup). Tested: physics.mjs weather suite (19 rows: μ and
  100-0 stops), assists.mjs setup (compound trade-offs, saved tyre / pressure reload, auto picks).
- F3 Money and upgrades: earn money per stage (time, clean run, bonuses); functional upgrades (engine,
  turbo, intake / exhaust, ECU / anti-lag, gearbox, clutch, differentials, brakes, suspension, tyres,
  weight reduction, roll cage stiffness, lights, underbody protection, radiator, reliability / damage
  resistance), each changes the physics; repairs cost money.
  Done (data + physics + wallet): 17 upgrade lines, 2-3 tiers each with price and exact effects
  (torque, turbo gain / lag, anti-lag, rev limit, shift time, clutch, brakes, travel, grip, mass, damage
  taken per area, engine loss when damaged, light reach, repair discount; some unlock tuning ranges);
  prize(): distance pay + time bonus vs par (speed-profile par) + clean run + no resets, DNF appearance
  money; repair costs from damage; garage in localStorage. API at the top of setup.js (getGarage, buy,
  setSetup, rangeOf, applySetup, parTime, prize, award, repair, startDamage). main.js applies the
  garage setup at stage start. Left open: shop / results / service UI calling award() and repair();
  Done (UI): garage Upgrades tab (tier pips, next part, price, Buy with the wallet), Service tab (carried
  damage bars, Repair everything, career stats); results screen after a solo finish: time, best, par,
  splits, resets, prize lines (award(): credited, damage carried), wallet, repairs due, Drive again /
  Garage / Quit. Carried damage is loaded at the start and on restart (startDamage). Autopilot runs earn
  nothing. Left open: the car's visual dents are not restored from carried damage; VR shows only a note.
  lights' reach is exposed as veh.lightRange for the night-stage renderer.

**G. Added by the owner (Dec 5)**
- G1 Daily seed: everyone drives the same seeded stage each day; leaderboards, top-time ghosts, replays.
- G2 Real wheel + pedals: USB steering wheels / pedals / shifters (Logitech, Thrustmaster via the
  Gamepad API, per-device mapping and calibration); VR hand-tracking pinch to grab the wheel.
- G3 Night stages: headlights + roof light pod (real light cones, shadowing near the car, dust in the
  beams), night sky, reflective marker posts.
- G4 Service area: a service park where the player personally modifies the car (walk around it,
  open panels, fit upgrades / tyres, repair damage) between stages; uses package F's setup / upgrades.

**H. Crashes and damage (owner, Dec 5)**
- H1 Realistic crash physics: car-vs-tree / rock / bank impacts with real energy (mass, speed,
  contact point), rollovers that tumble believably, airborne crashes, no bouncing off trees like walls.
- H2 Environment damage: trees snap / lean / shed branches, saplings and bushes bend and flatten,
  fences, posts, hay bales, tape, signs and roadside props break or scatter (pooled debris, settles
  and sleeps), ruts and marks stay where the car went off.
- H3 Car damage: visual (panel deformation by impact point, bumpers / mirrors / lights falling off,
  broken glass, scrapes, dirt) and mechanical (suspension bent -> pull and camber, steering offset,
  radiator / engine overheating, gearbox losing gears, punctures and rim damage, broken driveshaft).
  Repairs cost money in the service area (G4 / F3).

**Stage dressing, crew and recorded audio (Dec 5)** (src/stage/dressing.js,
src/fx/audio.js, src/pacenotes.js, crew in src/car/carModel.js; small hooks in main.js)
- Dressing is planned by `planStage(world, road)`, a pure function of the seed (own rng stream 41, no
  Math.random, nothing in src/gen touched: determinism.mjs 31/31): start gantry (truss + banner), TC /
  stage-start boards, start clock (lights + countdown), tents, generator / jerrycans / crates, cones,
  bollards, tape lines; flying finish gantry,
  flying-finish and stop boards; chevron boards on the outside of grade 1-2 / hairpin corners (some 3s),
  caution !-!!! boards before them, marker posts both sides every ~50 m (white reflectors left, red right),
  hay bales on hairpin / grade-1 apexes and jump landings, tape spots with parked (covered) cars at the
  outside of slow corners and at flat straight spots. Seed 1977 forest: 811 items, 7 spots, planned in ~20 ms.
- Drawing: one InstancedMesh per kind / part / LOD (rewritten from 256 m buckets near the camera every
  6 frames, per-kind draw distance, x0.62 on Quest); breakable items (posts, boards, bales, cones, tape
  posts) go to veh.props near the car and fly / tumble / lie when broken; restart puts them back.
- Crew: rigged driver (hands IK on the real rim, VR gloves when they hold it, head looks into the turn)
  and co-driver (CoDriver clip, glances up); seated so their eyes are at car.eye (the seat is lowered),
  the head of the camera's seat is hidden in the cockpit / VR.
- Audio: recorded engine (5 exterior rpm loops crossfaded + 2 interior loops, load filter), surfaces per
  surface and speed, wheelspin / squeal, underbody stones, impacts by type, prop hits, gear clunks,
  anti-lag bangs, biome ambience + rain; the
  synthesiser stays as the fallback. Pacenotes: built from the recorded co-driver words (intercom filter),
  speech synthesis only for words with no recording ("six", "long", distances > 200); countdown called.
- Fixed: pacenotes had left and right swapped (road curvature > 0 turns to the driver's right).
- Left open: hairpins are rare on most seeds, so hay bales are mostly on grade-1 apexes; GEN_VERSION not
  bumped (the dressing adds obstacles to the stage: bump it with the next generator change); driver arm
  reach to the rim not checked in a headset.

## Surface depth and hitch pass (Dec 5, after the owner's Quest drive)
Owner: "gravel doesn't look deep, snow too, mud also; check anything causing bad visuals or hitches".
- Found: road depth was colour / normal only (POM on the gravel scan within 16 m, no self-shadow; snow,
  tarmac, sand had no height at all); the ribbon was 13 columns across, so no rut, windrow or bank
  could exist as geometry; tyre tracks were flat dark strips.
- Surface depth (src/render/materials.js road, src/gen/chunk.js ribbon, src/fx/fx.js):
  - LOD 0 ribbon 41 columns (~0.22 m) + across-road vector; render only, physics / terrain / veg
    unchanged (determinism test 31/31, no GEN_VERSION bump).
  - Cross-section relief in the road vertex shader (PRF per surface, fades out by 60 m): wheel lanes
    at deck level, loose centre windrow and edge berms raised (gravel 6 / 11 cm, lanes 2 cm deep; mud
    lanes 7 cm deep with ridges; snow lanes 6 cm + a ~0.35 m ploughed bank at each edge; sand; tarmac
    ~flat). The slope bends the normal; 4 steps toward the sun per vertex give berm / bank shadows.
  - POM contact shadows: stones in the scan shade the gaps beside them (5 taps PC, 3 Quest).
  - Mud always wet (glossy film, standing water in the lanes that stays level and mirrors the sky);
    snow and ice sparkle (sun glints on hashed crystal facets, road + snow-biome terrain, < 18 m).
  - Loose stones / snow clumps / mud clods as instanced geometry on the relief, -10..+34 m around the
    car, hash per road sample (fx.js RoadBits: one draw, rebuilt every 2 m).
  - Tyre tracks are grooves: sun-facing wall lit, far wall and floor dark, rims of pushed-out
    material, depth per surface (snow 5.5 cm, mud 4.5, sand 3.5, gravel 1.4, tarmac rubber only),
    multiplied onto the road; uploads only the new quad (was the whole 3000-quad buffer per segment).
- Hitches (measured headless, Quest profile, forest seed 1977, 150 frames x 2 m, CPU ms per part;
  SwiftShader, so relative): vegetation update median 8.9 -> 0.8, p95 28 -> 5, max 58 -> 15; whole
  frame CPU p95 97 -> 70, max 244 -> 96; no program compiled mid-drive.
  - VegPool.classify re-copied and re-uploaded every far impostor matrix (~32k, 2.7 MB) every 4 m or
    250 ms: the far band is now static per-chunk blocks (arrival = write + upload of that block,
    removal = dead slots, rare compaction); the impostor shader hides what a near band draws (veg.js
    IMPREF). No time trigger. Near-band copies without subarray garbage.
  - Shader warm-up: every band's meshes (count 0) and a shadow proxy of every caster part draw for the
    first 4 frames (loading), so all programs incl. shadow-depth variants compile before the start.
    The generic renderer.compile(scene) of other objects belongs to package E4 (not added here).
  - Shadow casters (look.js CasterSets): rebuilt on chunk change / cascade movement only (was every
    reclassification, all cascades at once), one cascade per frame, far band culled per chunk block,
    uploads only the used range.
  - Chunks: one chunk build per frame once the start area is in (GPU uploads of several chunks
    stacked); bounding spheres, road normals and the horizon mesh's normals computed in the worker.
  - Left open: vehicle physics catches up to 0.1 s of steps after a long frame (src/car: cap lower); a terrain
    chunk's first GPU upload is still whole; the horizon mesh (3 MB) uploads in one frame every 700 m;
    the main loop's HUD innerHTML string each frame (main.js). Stones are not shadow casters (Quest
    cascade texels are ~9 cm); tracks in a raised windrow sit under the relief (they follow the deck).
  - Re-measured later on the combined tree (others' forest occlusion added): veg median 1.6, p95 9.9;
    7 programs still compile mid-drive. Probe: instanced MeshStandardMaterial meshes parented to the
    scene (frames 17-73; likely VegPool.ensure() swapping in new meshes as a band grows, or RoadBits),
    one car shadow-depth variant. Key diff vs the compiled program: output
    colour space srgb -> srgb-linear and tone mapping 6 -> 0, i.e. the render-TARGET variant: a second
    pass that renders the scene into a linear target (env / reflection probe, mirror or capture)
    compiles each mesh the first time that pass sees it. Fix: include that pass in the warm-up (run it
    once over the scene at load, or compileAsync with that target bound).
    Fixed (Quest perf pass): it was the mirror pass. On Quest (no post) its target is now flagged like the
    XR target (tone-mapped, sRGB-encoded, stored as plain RGBA8, the glass passes the image through), so
    it shares the main pass's programs; the plain shadow-depth program is warmed at load
    (look.js CasterSets.update). Probe after the
    mirror fix: 13 mid-drive compiles -> 1 (the car paint's alpha-tested shadow-depth variant); the warm
    caster now carries a map + alphaTest to match it, not yet re-probed.
  - Quest perf left open (perf pass, rendering agent):
    - Done (car / terrain pass): see "Car and terrain draw calls" below.
    - Multiview (OCULUS_multiview) needs a three.js upgrade past r170; dynamic resolution is not
      practical with r170's projection layers (foveation already rises when frames run late).
    - Real headset numbers: check ?prof on the Quest (trees near / occl ms line).

## Car and terrain draw calls (Quest perf, Dec 5)
- Car (src/car/carModel.js, controls.js, src/render/look.js): its static parts all have different materials,
  so merging by material saves nothing; the draws went instead:
  - wheels: tyre / rim / disc each one InstancedMesh for all four wheels (wheel 0's geometry, turned 180 deg
    for the other side; matrices from the suspension / steer / spin groups in sync()): 12 -> 3 draws. The
    dirt shader takes the instance matrix into account.
  - cockpit controls (pedals, handbrake, shifter) stay in the interior's draw: vertices tagged by part
    (aCtl), the interior material moves each part by its pivot matrix (uCtl): 6 -> 1 draw.
  - shadow proxy: the LOD1 hull (paint, body, interior; 15.7k tris) merged into one mesh drawn only into the
    shadow maps (look.js addShadowOnly / LOOK.shadowOnly: visible only inside shadowMap.render) and LOD1
    tyres instanced (shadow only); the LOD0 parts cast nothing. The crew (skinned) still casts; the
    pacenote book does not. Car in the shadow pass: ~28 draws / 160k tris -> ~5 / 71k (40k of it the crew).
  - Quest (q.carLite): cockpit view (desktop cockpit, VR) draws only the exterior triangles visible from the
    seat: assets/cars/fabia_cockpit.json from tools/build_cockpit_vis.cjs (ID renders from a 3 x 3 x 3 grid
    of head positions, x +-0.26, y -0.28..+0.3, z -0.35..+0.45 m around the eye: seat adjustment + head
    movement; grown by two rings of neighbours). Parts with <= 8 sliver triangles seen (body_4 underside,
    body_5 engine bay, glass_1) and the wheels are hidden; paint 22.9k -> 8.3k, body_2 11.1k -> 4.1k. Chase
    view: LOD1 interior (3k tris instead of 32k) and steering wheel; the pre-stage walk-round keeps the
    full car. The contact shadow under the car is hidden in the cockpit. Re-run the tool after
    tools/build_cars.mjs changes a car (a part whose triangle count differs is drawn whole).
  - Car in the main pass, Quest: cockpit 31 draws / 144k tris -> 15.5 / 91k; chase 40 / 158k -> 24 / 124k.
- Terrain (src/world/chunks.js):
  - LOD 2 / 3 chunks (no road, no shadows) are slots in 4 x 4-chunk block meshes: a chunk writes its slot's
    vertex ranges and the block's compact index (bufferSubData ranges), empty blocks return to a pool with
    their GPU buffers. Terrain in the main pass at 2600: 28 draws -> 14 (5 blocks + 9 near chunks).
  - Near chunks (LOD 0 / 1) built while driving no longer upload whole: an uploader mesh (empty draw
    range, frustumCulled off) carries ~110 KB of the new chunk's attributes per frame (three uploads a
    drawn object's attributes even when the range is empty); the chunk swaps in (old chunk or block slot
    out) when all of it is up. A cancelled chunk's buffers are freed through a throwaway geometry. If the
    scene is not drawn for 8 updates (loading screens) everything staged is shown at once.
  - Left open: a far chunk turning near (LOD 2 -> 1 at ~180 m) shows its road a few frames later than
    before (staging). Chunks next to the car that have no near ground drawn (after a reset / restart) are
    shown at once (whole upload), as before.


## Far trees popping (Quest, Dec 5)
Owner: "distant trees disappear and spawn when I get farther or closer, like not true silhouettes".
- Causes found: (1) occlusion culling (Quest: hidden behind 2.4 rows within 200 m) counted the full crown cover
  right up to the canopy top, so tree lines on ridges / across valleys whose tips stood over the front rows were
  culled, and hide / unhide was instant (no fade) with little hysteresis; all hidden trees popped back at the 200 m
  sweep edge. (2) A chunk changing LOD rebuilt its tree states from zero: every culled tree in it reappeared and
  was culled again by the sweep (a blink of the whole chunk), and the occlusion grid's density changed with the
  LOD. (3) LOD 2 / 3 chunks dropped half of the small trees (182 m on Quest): pop at the ring. (4) At the streamed
  radius trees ended at the chunk edge while the horizon canopy only rose from R to R + 180 m (14 m x forest mask,
  partly hidden by its polygon offset, pale from Fresnel at grazing angles): the treeline dropped / vanished there.
- Fixes (src/world/vegpool.js, src/render/veg.js, src/world/chunks.js, src/gen/chunk.js, src/gen/worker.js):
  - culling only for really hidden trees: the tip ray must be hidden too; for culling crowns count as cones (a ray
    within 6 m of the canopy top counts proportionally less); tip above the eye needs 1.5 x; hysteresis in at
    1.1 x cull / out at 0.8 x; hide and unhide fade over 0.5 s (states 6 / 7), also past the sweep radius.
    The model / impostor switch (occ.full) is unchanged (no extra models).
  - chunk LOD change: the same trees (matched by position) keep state / tau / fades.
  - far chunks keep all trees; small trees (< 13.6 m, half by position hash) dither out per tree over 0.9-1.8 x
    the LOD 2 ring (impostor layer fraction carries the per-tree distance; FARFADE.zw).
  - horizon handover: impostors dither out over [view - 150, view - 70] m (Quest 370-450) while the horizon
    canopy rises over the same band; canopy = stand height from the tree field's own fields (chunk.js
    standCanopy: ~90th percentile of the tops, x cover), on the highest ground within half a cell, per-vertex
    jitter (0.8-1.2), cover-weighted dark green, specular cut and diffuse darkened (crown self-shade), no polygon
    offset, far grid centre snapped to the grid step (rebuilds no longer shift it).
- Measured (headless Quest profile, seed 1977 forest, at=2600, car view): draws 129 -> 130, tris 726k -> 738k,
  vegetation triangles 401k -> 413k (the +12k are thinned / horizon-faded impostor quads, clipped in the vertex
  shader); occlusion sweep within its 1 ms slice. determinism.mjs 31/31.
- Left open: the canopy is a 50 m grid (Quest 4 km / 160), so its outline is jagged at grid spacing, not at tree
  spacing; in the handover band it reads a little paler than the impostors toward the sun; at > ~20 m/s chunks
  ahead can arrive inside 450 m (their trees then dither in from the band, no hard pop); check in the headset.

## Quest vegetation triangles, tree density, treeline outline (Dec 5)
Headless Quest profile (seed 1977 forest, cockpit, `measure`: main pass / shadow passes / vegetation in the main pass):
| | at 400 before | at 400 after | at 2600 before | at 2600 after |
|---|---|---|---|---|
| main pass tris | 565k | 502k | 717k | 585k (incl. +22k crown fringe) |
| shadow passes tris | 396k | 327k | 665k | 448k |
| vegetation tris | 279k | 189k | 431k | 275k |
| of it impostor quads | 71k | 71k | 70k | 70k |
| LOLIPOP models | 42k | 20k | 149k | 64k |
| grass / ground cover / props | 140k | 72k | 187k | 115k |
- LOLIPOP Quest LODs (tools/build_veg_lolipop_quest.mjs -> assets/veg/lolipop/quest.json + quest.bin, 479 KB): index
  buffers only, over the pack's own LOD vertices (no new GLBs or textures). q0 (near tier, was LOD1 / LOD2 for the big
  birches) ~55 %, q1 (mid tier, was LOD2) ~55 % for firs (card borders locked: unlocked, the branch strips collapsed to
  slivers and the crown went see-through) and ~30 % for birches. Sheet: tools/lolipopsheet.html?q=lo now also
  draws tiers 'q0' / 'q1'.
- Ground cover (same tool -> assets/veg/props_quest.*): the far band of grass / ferns / weeds / shrubs / scrub / the dead
  tree draws simpler index buffers over LOD1 (grass blades 4 -> 2 triangles, fronds ~45 %); full grass blades only
  within ~6 m (was 8.8), the dead tree's 5k-triangle twig LOD0 within ~19 m (was 31).
- Forest occlusion on Quest: models for the first 1.1 rows (was 1.5) past occ.keep (15 m; within it every tree keeps
  its model as before); the crossfades are unchanged.
- Left: the 70k impostor triangles are the whole far band (one draw, ~33-35k quads within the streamed circle;
  hidden / thinned ones are collapsed in the vertex shader, so they cost vertices, not pixels). Cutting them needs
  per-block frustum culling (multi-draw or blocks ordered by direction); restricting the band to chunks inside the
  horizon handover radius was tried and saved only ~2k (the streamed set is already round). Vegetation without
  them: 205k at 2600, 118k at 400. The main pass is still over 350k: car 101k, terrain 186k, horizon 51k + fringe 22k.
- Tree density (GEN_VERSION rally-gen-6, docs/SEEDS.md): the tree field held one tree per 4 m cell, so trees 2 added
  only ~40 % (dense stands were already full). Above 1 the cell is 4 m / sqrt(trees) with the same per-cell chance:
  36 chunks of seed 1977 forest: trees 1 16.9k, 1.5 25.3k, 2 33.6k (was 23.5k). Trees <= 1 are unchanged; the horizon
  canopy (standCanopy) uses the same cap; treeShade searches 8 m whatever the cell. Quest at trees 2, at 2600: main
  671k, vegetation 352k (impostors 139k: 69k quads), shadow 465k; models 116k (the occlusion keeps the near model
  count about flat: 50 -> 66 LOLIPOP instances).
- Treeline (src/world/chunks.js farMaterial, src/gen/worker.js fidx): the canopy sheet stands at 0.92 x the stand
  height; a second draw of only the forested cells within 3 km (fringe index from the worker, double-buffered and
  uploaded in slices like the vertices; ~22k triangles at 2600) raises them to 1.12 x and alpha-tests crown discs on
  a 4.5 m jittered grid (alpha to coverage). Where a crown would be under ~3 px wide (screen x derivative, so the
  grazing foreshortening does not count) the cell doubles per level, crossfaded, so far outlines show clumps instead
  of pixel noise. Per-vertex jitter cut to 0.9-1.1 (the fringe does the raggedness).
- Check in the headset: grass verges 6-20 m (2-triangle blades), fir crowns at 18-45 m (q1), trees behind the first
  row turning to impostors (crossfade, should be invisible past 15 m); the treeline on ridges 0.5-3 km (crowns along
  the top, no 50 m steps; any shimmer / dotted band at the edge while driving; the 3 km fringe edge); frame time at
  trees 2.

## Realism details (dust, glass, racing line, dressing)
- Gap list from screenshots vs real WRC / national stages, by impact: (1) dust / powder clouds (were flat discs or
  nothing), (2) clean windscreen, (3) roost as flat discs, (4) no racing line / corner cuts, (5) no timber stacks,
  (6) no pole lines, (7) no stage signs, (8) brakes never glow, (9) no anti-lag flames, (10) open: light shafts in
  dust, puddle splashes, night lamps, birds, low cloud, culverts, stone walls.
- Built 1-9: src/fx/dust.js (new), fx.js (plume / powder / mist, clods, racing-line lanes), materials.js (uLine,
  corner cuts), carModel.js (glassDirt, discGlow, exhaustFlame), dressing.js (log piles, poles + wires, signs),
  main.js (antilag bangs -> car.backfire). Dressing uses its own rng streams (R 60/61/62, R 11 per corner), so
  generation output and determinism.mjs are unchanged (38 / 38).
- Quest cost: +4-5 main-pass draws (dust 1, log piles, poles, wires, signs when in range); triangles ~+20-25k.
  Snow 1977 at 900 m: chase 111 draws / 535k, cockpit 99 / 501k.
- Guesses to check in the headset: exhaust position on the Fabia (the GLB has no exhaust node), the single central
  wiper arc, glare strength into a low sun, dust overdraw / frame time when following a long plume, flame visibility
  in daylight. Log piles have no collision.

## Stage finish, saved times, results (Dec 6, owner: "nothing happens when I finish")
- Cause: the finish handler did run (desktop got its DOM results), but in the headset nothing showed: the results
  panel was DOM only, the FINISH note lasted 8 s on the dash, award() was only called by the DOM panel (no money in
  VR), and the line was 60 m from the end of the road, so a car at 100+ km/h braking at 0.6 ran off the road's end.
  The best time was saved under rally.best.<code> but never shown anywhere. pace.useAudio() had also slipped into a
  comment in main.js (the co-driver fell back to speech synthesis).
- src/stage/finish.js: flying finish 280 m before the road end, stop control 240 m after it (boards, tent at
  the stop, cones across the road at the end); stopControl(): a 3.2 m/s^2 braking curve to the stop board
  (throttle cut and brakes above it, held on the handbrake once stopped). Shared by main.js, net.js, dressing.js,
  pacenotes.js ("200 to finish" sorted in place, no calls past the line), map.js (splits at thirds of the timed
  stage), setup.js parTime (to the line).
- main.js: splits and the finish are timed after veh.update, interpolated inside the frame; past the line without
  a clean crossing (reset, road-match jump) the clock stops at once. Jump start: +10 s (moved 1.5 m before GO).
  Resets after the finish cost nothing. On the line: beep, co-driver "flying finish (, new best)", the run saved,
  the prize credited (award()), then the results once the car stands (or after 9 s).
- src/stage/times.js: localStorage 'rally.times.v1|<stage code>|<car>' = { runs: [{ date, time, splits, pen,
  resets, jump, car, setup, assists, dmg, avg, mp }] } (60 kept, the top ten always). Autopilot runs and ?at= runs
  are not saved or paid (?record: tests). Shown: results (top ten, delta to PB, NEW BEST), the menu Stage step
  (best per car under the seed, the daily note, each approved card), HUD and VR dash (split delta vs the best run).
- Results: src/ui/results.js (desktop modal) and src/xr/vrresults.js (in-world panel in front of the eye, laser +
  trigger, A restart, B next stage, Y-hold pause still works). Next stage: the next approved stage, else a new
  random seed with the same biome / weather / length / modifiers (desktop starts it at once; the headset returns
  to the menu's Drive step, a new session needs a click). Garage in VR: the menu's Car step.
- Multiplayer: the host still verifies every finish (net.js); each player saves its own local copy; the results
  panels list the room (net.resultRows()); the host's Restart is the next run (requestStart). A different seed in
  a room still needs a new room.
- Tests: tools/tests/finish.cjs (desktop), tools/tests/finish-vr.cjs (IWER).
- Check in the headset: the panel's distance / size (0.6 m, 66 x 46 cm), laser hits on the four buttons, A / B,
  the auto-brake feel after the line (too early / too soft?), the co-driver's finish call (speech synthesis).

## View-direction budget, depth down the road, far silhouette trees (Dec 6)
Owner (Quest chase cam, rain, tarmac, forest valley, ridge ahead): "add more depth down the road, focus less on the
side-of-road trees' farness; few fake silhouette trees in the far distance; no need to render behind me or where I'm
not looking". In the shot the far ridge was flat grey, its top a white speckled band, the road end flat grey.
- View budget (new src/world/viewcone.js; chunks.js, vegpool.js, veg.js): one budget direction follows the camera
  (desktop) or the head (VR; main.js passes xr to chunks.vegUpdate), snapping once 10 / 8 deg away (small head
  movements change nothing). Forward cone +-60 deg (VR +-75), 30 deg taper: streamed to q.view x viewFwd (Quest 700 m,
  PC 1375 m; was 520 / 1100 all round), chunk LOD distances x 0.72 (LOD 1 ground + road ribbon to ~250 m ahead on
  Quest, was 182); beside 0.55 x q.view, LOD x 1.5; behind the near ring only (Quest 208 m, PC 300 m: mirrors, shadows
  toward the sun). Tree model bands / 1.6 beside, / 2 behind; small far trees thin out at 0.55 x the distance beside.
  Hysteresis: LOD keeps within 10 % of a ring, a live chunk is kept to 1.12 x the radius (and 4 s as before).
- No holes by construction: the far-band handover (impostors out / horizon canopy in) and the horizon mesh's inner
  edge use the radius actually streamed in each direction (32 azimuth bins, rays through the drawn chunks every 2nd
  frame; drops at once to what is drawn, eases at 320 m/s to what is wanted, so a chunk leaving fades out before its
  4 s drop). After a 180 deg turn the horizon canopy + crown fringe stand beyond ~150 m and the trees fade in as the
  chunks arrive (checked headless: camera turned 180 deg after settling, screenshots at once and after streaming: no gaps).
- Horizon ground (chunks.js farMaterial, worker.js 'far'): macro tone (value noise 25-400 m), dark rock on steep
  ground (noise-broken, strata) and never under a closed stand, darker soil; canopy dark conifer green with lighter
  deciduous patches. Crown fringe: crowns are conifer green with their own tint and a rounded shade, no specular, and
  a hard cut instead of alpha to coverage. The white band was the crowns taking the vertex colour of rocky crests
  (0.33 grey x 1.12, lit from the sky) plus alpha < 1 written into the XR eye buffer (three's XR layer has alpha).
- Measured (headless, seed 2024 tarmac 12 km, chase, at=6000 / 10700; main pass = renderer.info after the scene
  render, shadow = inside shadowMap.render; before -> after):
  | | Quest rain 6000 | Quest clear 6000 | Quest clear 10700 | PC clear 10700 |
  |---|---|---|---|---|
  | main draws / tris | 124 / 493k -> 123 / 502k | 121 / 485k -> 119 / 492k | 117 / 494k -> 122 / 491k | 151 / 1.97M -> 168 / 1.98M |
  | shadow (cascade-0 frame) | 77 / 299k -> 77 / 265k | 77 / 296k -> 71 / 246k | 64 / 260k -> 63 / 239k | 247 / 2.16M -> 241 / 1.87M (all) |
  | live chunks | 66 -> 57 | 66 -> 57 | | 180 -> 143 |
  | impostor tris | 37k -> 30k | 37k -> 30k | | 99k -> 82k |
  | terrain draws / tris | 16 / 77k -> 16 / 93k | | | 20 / 111k -> 32 / 158k |
  The savings beside / behind (chunks -14..-21 %, impostors -18 %, shadow tris -8..-17 %) pay for 1.35 x the reach
  ahead (impostors to ~630 m instead of 450 on Quest) and finer ground / road ahead; Quest main draws stay ~120.
- Left open: in rain the fog's in-scatter colour (look.js AT_FISO = 0.75 x horizAway) is much darker than the cloud
  deck, so far ridges converge to a dark grey silhouette instead of stepping lighter toward the sky (clear weather
  steps fine): lighting package (sky.js / look.js). PC main draws +17 (near terrain chunks ahead).
- Check in the headset: head turns (look over each shoulder and behind for 1-5 s): no holes, how fast trees come back
  ahead after looking behind > 4 s (cached chunks rebuild at one per frame); LOD changes at the cone edge while
  steering through hairpins (desktop chase snaps at 10 deg); the treeline on far ridges (dark crowns, no white dots);
  the road ribbon ahead to ~250 m; frame time with the longer forward reach.

## No NPCs (Dec 9, owner: "remove all npcs from this game and clean up that code")
- Removed: the spectators, marshals, officials and police along the stage (src/stage/people.js, the Grab3D
  characters in assets/characters, their test view tools/tests/people.html) and the crowd audio (positional crowd
  beds, cheers and air horns at the spots; assets/audio/crowd). Kept: the player's driver body and glove hands, the
  co-driver (crew, reads the pacenotes), other players in multiplayer, and assets/characters/anim_library.glb (the
  driver rig's skeleton and clip source, tools/rig_driver.mjs).
- The dressing still takes the random draws the people used (dressing.js skip()), so every prop, tape post and
  parked car stays exactly where it was for a seed (planStage output compared item by item on four stage codes);
  GEN_VERSION unchanged.

## Physics and logic pass (Dec 23)
- Car: 0-100 tarmac 5.75 -> 4.65 s (clutch holds the launch rpm, shorter 1st; top speed still 235 mph stock); holds
  on slopes and on brake + handbrake; aids and the multiplayer check follow the car's real top speed. Every damaged
  zone changes grip / drag / toe, impact damage grows with speed, brakes heat (fade from 600 C). The road weathers
  from GO, not while waiting (`veh.stageT`, `veh.hold`), and every run starts with fresh tyres and brakes (`fresh()`).
- World: src/world/solids.js holds the collision circles measured from the meshes. Thin stems and bushes give way for
  their energy and fall, trunks / logs / rocks / every dressing prop stop the car, low stumps are ridden over.
- Water: puddles drag per wheel and splash; dust, spray and powder follow the live water and snow the tyres feel.
- Stage: src/stage/course.js (cuts cost the missed metres at 12 m/s in 5 s steps, wrong way, resets go back to where
  the car left the road, splits and finish wait until the position can be believed). Caution boards stand before the
  corner they warn of.
- Tests: `solids.mjs`, `course.mjs` new; `physics.mjs` has a `damage` suite.
- Left open: a multiplayer run in which the stage position jumps to another leg is refused by the host as "jumped";
  FINISH_BACK leaves a gravel car about 240 m to stop, too short above ~240 km/h (changing it voids saved times).

## Optimization pass (Dec 24, "without breaking anything in game or visuals")
- Same picture, same physics, less work a frame; what, why and the numbers are in docs/PERF.md. Quest profile, forest: objects drawn from
  the seat 168 -> 85, in the mirrors 49 -> 11 a frame, main thread 5.5 -> 3.8 ms, garbage 366 -> 239 KB a frame, a near
  chunk in the worker 94 -> 40 ms, a quarter fewer fragments shaded from the chase camera. GEN_VERSION unchanged.
- New rules for new code: a solid mesh gets its place in the draw order (docs/VISUALS.md); a material that takes the sun from behind or reads
  `directLight` later defines `SUN_SEES`; what hides itself out of view does it in a `cull(frustum)` called from `scene.onBeforeRender`
  (main.js: once for each pass, the headset's frustum holds both eyes); the scene's matrices are worked out once a frame, before the mirrors.
- The start now waits for every picture (assets.js `assetsIn`): a download that never ends holds the loading screen, as a chunk or the car did before.
- Left open: `bonnetPoint` (src/view.js) casts ~135 rays while loading, perhaps 1 s on the headset: store the point per car. The rest that
  is drawn and hidden stands behind the cabin or the wood; finding it needs occlusion queries, not frusta.
- Check in the headset: frame time with ?prof in the forest, turning the head fast (nothing may appear late at the edge of the view), roadside signs in
  the mirrors, the time from Drive to the start.

- Multiplayer: every player's car shows in its own model, paint, finish, rims and livery (`carCard` in `src/net/net.js`, sent on joining, protocol 4). Other players' cars still throw no dust and make no sound.
- Exhaust flame follows the exposure: orange at night too, not a white ball.
