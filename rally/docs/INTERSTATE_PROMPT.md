# Build prompt: seeded interstate (biome `interstate`)

Paste this to continue the work. It is also the spec the tests hold the code to.

> You are extending the rally game in `rally/` with a **US interstate modelled on I-81 in Virginia**: wooded hills, grass
> median, W-beam rails, green guide signs. It must look like a photo and run at headset speed. Keep every existing feature
> (stage codes, chunk streaming, physics, VR, weather, multiplayer sending only the code). Do not fork them: extend.
>
> **Seed.** Everything comes from the stage code. `src/gen/highway.js` is pure: no `Math.random`, no three.js, own rng
> stream. Same code = same road on every machine. Same draws in the same order, so a slider never reshuffles a seed.
>
> **Network, not a line.** All roads (two carriageways, collector-distributor roads, crossroad, ramps) share the sample arrays
> of `road` (2 m samples): the stage is `0..N-1`, the others follow up to `T`. The engine's +d is the DRIVER'S RIGHT.
> Ramps are never drawn by hand: clothoid - arc - clothoid, placed by symmetry so both ends land on a lane centre, and their
> height is the parent road's own plane until the pavements part, then a cubic to the other parent's plane.
> Bridges are a second layer: the ground is cut by everything except deck samples; a car uses the deck only if it is at its level.
>
> **Real numbers.** Lane 3.7 m; shoulders 3.0 right, 1.2 left; median 18 m; main curves R >= 900 m; grade <= 5 %; loops R 46-58 m;
> ramps <= 7 %; clearance >= 4.9 m; exit lane >= 168 m; entry lane >= 300 m + taper >= 91 m; dashes 3 m on, 9 m off; clear zone 10 m;
> W-beam top 0.79 m; exit signs before every exit and in the gore.
>
> **Extremely visual for cheap** (budget on top of the rally frame: 40 draws, 150k triangles, 0.5 ms):
> 1. Shape and light first. Correct banks, cuts, sight lines and scale read as real before any texture does.
> 2. Reuse: scanned asphalt, ground, trees, sky, shadows, fog are already loaded. Add shaders, not files.
> 3. Detail lives in the shader: wheel polish, oil line, tar-sealed cracks, paving joints, rumble strips, wet sheen.
> 4. Paint is thin geometry, widened to a pixel far away with its alpha lowered: no shimmer in the headset.
> 5. Merge by 384 m tile and material. Repeated things are instanced. Nothing past its useful distance is drawn.
> 6. Breakup everywhere: no constant colour over 10 m, no visible repeat, nothing perfectly clean.
> 7. Compare each view with the reference photos (I-81 driver's view, cloverleaf from the air), then fix the worst difference.
>
> **Cars.** Only the realistic ones. Drive: Saloon '97, Highway patrol '04. Traffic: SUV, pickup, minivan, sedan, Swift, box truck.
>
> **It is not done until** `node tools/tests/highway.mjs` passes over many seeds (joins, steps, grades, radii, clearances,
> crossings, lane lengths, determinism), the old tests still pass, and the pictures were looked at.
>
> **Order.** 1 cloverleaf + 2 km each way. 2 traffic on the lane graph. 3 the two cars. 4 diamond, river bridge, rest area,
> partial cloverleaf, turnarounds, 30 km.
>
> **Built.** All of the above. A stage takes its junctions in turn (cloverleaf, partial cloverleaf, diamond), a river where the
> land is low, rest areas and turnarounds where there is room. Traffic stops at the diamonds' stop lines and is off in multiplayer.
> Pictures: `tools/tests/photo.cjs` (`f: 'net'` and `'river'`), `tools/tests/hwview.cjs` for seconds instead of minutes.
