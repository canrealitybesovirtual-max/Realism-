# Cendrevoir-sur-Val: build roadmap

Source of the design: `docs/CHAT_TRANSCRIPT.md` (the owner's planning chat). Read it briefly before every change.
The planning files named in it (build brief, plan.json, siteplan.py ...) were not kept; this folder rebuilds them from the chat.

## Rules
- One build step per push. Nothing from a later step is started in an earlier one.
- `node cendrevoir/test.mjs` prints `TESTS OK` before every push (layout checker + build checks). A step may not break what a past step built.
- One build for PC and Meta Quest (WebXR). No screen-space effects in VR. Budget: about 150 draw calls, at most 2 real lights.
- Pixel rule: 32 texels per metre on every surface (walls, ground, props), nearest magnification, so pixels look the same size everywhere.
- The plan (`plan.mjs`) is the single source of truth for the layout. Geometry, colliders and the checker all read it.
- Realism first: real-world sizes (streets, quays, stairs, doors), real light later; the pixel look is a texture style, not a size cheat.

## Step 1: the first town (core canal town, 240 x 200 m)
1. **Town blockout** (done when pushed): plan as data + checker; ground, split-level canal (street, wharf, water), 3 bridges the wharves pass under, wharf stairs, the lock, town walls and gates, the Belvedere hill and stair; buildings as plain blocks with roofs; the 16 doors marked; walk on PC and Quest; pixel textures.
2. **Building kit**: facades from the plan (windows, doors, shopfronts, cornices, roofs, chimneys), the oriel turret, bell tower, villa, gates. Corner pieces fit every join.
3. **Light and weather**: sky and sun, the three moods (Bleak Mist, Slate Dusk, Foggy Night), fog slider, drizzle, texel-stable light, lit windows, lamp pools.
4. **Street furniture**: lamps, bollards, benches, quay trees, railings, signs, post box (instanced).
5. **Canal life**: water surface, moored boats, the rowboat, the working lock, cellar doors on the wharf.
6. **Café Le Pétrin**: first interior, doors that open, the pastry case and window table.
7. **Calendar and time**: Friday 2 October 2026 from 06:30, real sunset, bells and the Angelus.
8. **Shops**: hours, staff, 2026 prices, wallet, bag.
9. **Residents**: 19 people and 6 cats on daily routines.
10. **Jobs and the test day**: bread round, café rush, lock hand, lamp round ... one full Friday 06:30 to 22:30.

After each step the owner tests it in game (PC and Quest).
