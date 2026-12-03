# Floor 100 room-by-room production brief (the user's standing rules, Dec 2026)

Floor 100 = the 100 Level, rooms #202-#256 (ROOMS.md numbering). Goal: every room a photorealistic, logically equipped,
performance-optimised part of one believable military bunker, inside the existing three.js project (keep its look,
architecture, lighting, colours, pipeline; do not redesign the game). Balance three non-negotiables: maximum realism,
logical design, maximum performance; realism never by brute force (polygons, texture size, light count, prop count).

Phases: 1 audit every room (number, purpose, dimensions, structure, doors, corridors, props present / missing, textures,
materials, geometry, optimisation, realism, needs) against the stored layout reference (refs/index.md, levels.mjs); room
diversity (legit repetition vs lazy duplication; repeated categories need variation); a master classification before
decorating. 2 room production in strict numerical order, one room complete before the next: purpose and research, a
room-specific prop inventory, asset completeness (> 50 % missing: research free GLB / CC0 assets online, check licences;
else an optimised original), geometry (proportions, wall thickness, doors, bevels, no floating / overlapping / gaps /
z-fighting), materials (correct UVs, texel density, roughness / metal, wear without overdoing grunge, shared atlases),
environmental depth (only justified detail), logical placement (contact, mounting heights, access, no blocked doors),
optimisation (instancing, shared geometry / materials, merging static, culling, atlases, compression, baked AO / light,
simple collision, efficient shadows), LOD (0-3 where it pays, no popping), baking (static only), VR and functional
testing (frame time, draws, triangles, memory, collision, doors, neighbours), final inspection from several viewpoints.
3 completion checklist (realism, technical, performance, integration). 4 a permanent tracker (ROOM_TRACKER.md) with
the fields and statuses below and an overall %, and a report after each room (number / purpose, work, props added,
assets researched, realism gains, optimisation, bugs fixed, remaining issues, status, next room). 5 whole-bunker
inspection at the end.

Statuses: NOT AUDITED, AUDITED, IN PROGRESS, ASSET RESEARCH, GEOMETRY COMPLETE, PROPS COMPLETE, TEXTURES COMPLETE,
OPTIMIZATION COMPLETE, TESTING, NEEDS FIXES, COMPLETE.

Absolute rules: realism throughout; every room a real purpose; every prop justified; materials behave like the real
thing; believable construction; enough depth; performance considered while building; keep quality when optimising;
reuse without repetitive rooms; keep lighting / colours / architecture; do not rewrite unrelated systems; modular code;
save often; never skip a room; never call a room finished with open issues.

## Production rules added by the user (Dec 3), enforced in code
- No prop clips through another prop. No prop floats above (or sinks into) the floor, a shelf, a desk or a lid.
  zc-settle.mjs runs after the room dressing: snaps each item onto the surface under it, slides items back onto their
  shelf / desk and off shelf legs, and leaves out anything that still intersects (with what stands on it); test.mjs fails
  if a second pass would still change anything. Shelf / desk heights come from the drawn meshes (tools/fix_tops.mjs).
- No see-through wall edges: wall faces close convex corners (and free wall ends get an end face) in zc-build.
