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
Order changed by the owner on 6 Dec 2026 (church, scale, props and mountains come first). Each item is one push.
1. **Town blockout** (done): plan as data + checker; ground, split-level canal (street, wharf, water), 3 bridges the wharves pass under, wharf stairs, the lock, town walls and gates, the Belvedere hill and stair; buildings as plain blocks with roofs; the 16 doors marked; walk on PC and Quest; pixel textures.
2. **The church and its square** (done): Saint-Val as a large, tall, beautiful Gothic parish church (real Alsace proportions: nave, aisles, buttresses, tall traceried windows, west portal and rose, apse, a tall stone spire) standing in a big open square sized by real square rules. The square, its streets and the main line are re-planned around it; the checker tests it.
3. **Building kit at true scale** (done when pushed): every building checked against real sizes (floor heights, plot widths, eaves, roof pitch, doors, windows); facades from the plan (windows, doors, shopfronts, cornices, plinths, dormers, chimneys, crow-stepped and Dutch gables), the oriel turret, villa and gates. Reference: the owner's own game file (see REFERENCES.md).
4. **Real props, PS1 style** (first part: trees, done when pushed): free licence-clear models (CC0 first: trees, bushes, lamps, benches ...) found online, converted offline into detailed low-poly PS1/PSX models with pixel textures (32 texels per metre, nearest filter); instanced; credits kept in `docs/CREDITS.md`.
5. **Mountains and the valley** (done when pushed): the backdrop from the region map (`refs/regionmap-v3.png`): vineyard slopes north of town up to the Chateau du Haut-Val, forested ridges north and south, chaumes on the summits, the Lac du Val to the west, the valley floor with fields, hedges and the canal running east and west, two far ridge rings fading into the fog. Baked low-poly terrain, no live geometry past the playable area.
6. **Light and weather** (6a lit windows, lamp pools and halos; 6b mist levels, drizzle and the three moods done when pushed): sky and sun, the three moods (Bleak Mist, Slate Dusk, Foggy Night), fog slider, drizzle, texel-stable light, lit windows, lamp pools and halos, mist banks.
7. **Street furniture** (done when pushed): lamps, bollards, benches, railings, signs, post box, bikes (instanced).
8. **Canal life** (8a moving water, 8b ducks, 8c moored boats, 8d the rowboat you can take out, 8e the working lock done when pushed): water surface, moored boats, the rowboat, the working lock, cellar doors on the wharf.
9. **Café Le Pétrin** (first part done when pushed, started early at the owner's request): first interior, doors that open, the pastry case and window table. Then the shop interiors one at a time: Boulangerie Moreau (9b), the fleuriste (9c), the pharmacie (9d), the épicerie (9e), La Poste (9f), the Brasserie du Quai (9g), the bibliothèque (9h), the salon de thé (9i): every shop door has its room. Then your flat on Quai Nord (9j), the first room behind a house door, the lock keeper's house (9k) the wine cellar under the quay (9l) the rowing-boat hire (9m) the municipal workshop behind its carriage doors (9n) and the Musée de la Villa Jaune (9o: an entrance hall in the turret, the gallery in the villa's ground floor). Then the church of Saint-Val (9p: the whole church hollow, nave, aisles, tower hall, choir and apse under rib vaults). Every door in town now has its room.
10. **Calendar and time** (10e done when pushed): Friday 2 October 2026 from 06:30, real sunset, bells and the Angelus. (10a, atmosphere, started early at the owner's request: sun shafts and dust in the church, footsteps by surface and room, wind, the canal, birds, the church bells every two minutes; 10b: chimney smoke, falling leaves and leaf drifts, canal mist; 10c: pigeons on the squares that fly up to the roofs when you come near; 10d: candle flames flicker in the church.)
11. **Shops** (done when pushed): hours, staff, 2026 prices, wallet, bag.
12. **Residents**: 19 people and 6 cats on daily routines.
13. **Jobs and the test day**: bread round, café rush, lock hand, lamp round ... one full Friday 06:30 to 22:30.

After each step the owner tests it in game (PC and Quest).
