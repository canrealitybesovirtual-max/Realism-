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
2. **VR**: grab the steering wheel with both grips (hands drive the wheel angle), seated recentre,
   world-space dash HUD and pacenote board, haptics per surface / impacts, comfort (horizon lock
   option, vignette on big jolts), 72 / 90 Hz, foveation, IWER emulator test.
3. **Multiplayer**: host-authoritative countdown with a shared start time, finish times checked by
   the host, results board, late join, ghost cars with the real car model, co-driver seat with live
   pacenotes, version / stage-code handshake. Two-page headless test with a local PeerJS broker.
4. **Weather and biomes pass**: every biome x weather screenshot-checked against the visual standard.
5. **Performance**: Quest budget (tris, draws, texture memory), KTX2 if a tool is available,
   profiler numbers recorded in docs/PERF.md.
6. **Shipping pieces**: credits screen (all CC-BY lines, NC flagged), approved-seed list in the
   menu, determinism test (same stage code -> identical chunk hashes), autorun stage test,
   pause menu, restart / reset, settings saved.
7. **Pull every other asset the game needs from the internet** (CC0 first, CC-BY with credits):
   recorded engine / turbo / anti-lag / gearbox / gravel / tarmac / skid / impact / rain / wind /
   forest ambience / spectator crowd sounds, co-driver voice samples; rigged characters (driver and
   co-driver with helmets for the cockpit, spectators and marshals along the stage, animated); stage
   props (start / finish arch, timing boards, stage arrows, marker posts, hay bales, tape, flags,
   spectator cars, service area); road signs; HDRIs per biome and time of day; anything else that
   would make a real rally stage feel complete.
