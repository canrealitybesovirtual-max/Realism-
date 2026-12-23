# Visual standard (owner's rule)

Hyper-realistic environment everywhere. No flat, fake or poorly lit area, no missing depth.
Extreme but physically sensible light and shadow. Use every three.js technique that adds realism,
then keep it fast with LOD and culling. Every visual change is screenshot-checked against real
rally photos before it is called done.

## Checklist (what "real" means here)
- **Shadows**: sun shadows from trees, banks, car and rocks on the road and ground, crisp near the
  car, soft and present 100 m+ out (cascaded shadow maps, texel-stable). Contact shadow under the car.
- **Occlusion**: baked AO on terrain (concavity, under canopy), crown AO inside trees, GTAO on PC.
- **Light balance**: sun : sky roughly 4-8 : 1 on clear days, overcast soft and grey, AgX tone mapping,
  no washed-out ground.
- **Atmosphere**: height fog (valleys hazy, ridges clear), aerial perspective (distance loses contrast,
  goes blue), sun glow in the haze, horizon terrain to many km (no fog wall, no void).
- **Trees**: real bark and real branch cards, varied species / ages / dead trees, crown self-shadowing,
  light through needles when back-lit, wind, LOD chain ending in octahedral impostors.
- **Ground**: scanned textures, no visible tiling (two-scale / stochastic sampling, macro variation),
  scanned clumps of grass, ferns, needles, branches, stones; colour taken from the ground underneath.
- **Road**: scanned gravel / mud with parallax height, compacted wheel lanes, loose berms, ragged
  edges into grass, puddles and wet sheen in rain, tyre tracks that stay.
- **Materials**: physically based values, specular anti-aliasing on gravel, wet darkening.
- **Car**: real model, clear coat, dirt build-up, interior for VR.

## Technique table
| Technique | Where | PC | Quest |
|---|---|---|---|
| Cascaded shadow maps (sphere-fit, texel-snapped, global shader patch); far cascades skip single casters (driver, props) whose shadow lies inside a nearer cascade; the car is left out of all of them (it has its own map, next row) | sun; terrain + LOD0/1 trees cast | 3 x 2048, 240 m | 2 x 1024, 70 m, cascade 0 every 2nd frame, cascade 1 every 3rd, cheapest tree LOD in both cascades |
| Car shadow square: one more shadow light renders only the car (LOD1 hull proxy, wheels, crew) into a 6.6 m square around it every frame, texel-snapped; the shader multiplies it onto the cascade result, so the car's shadow on the road, the wheels and in the cabin stays crisp while the cascades get cheaper (8 draws, ~67 k tris) | look.js SunCascades.updateFocus, CasterSets.skipFocus | 2048 (3.2 mm texels) | 1024 (6.4 mm texels) |
| Physical sky (Rayleigh + Mie + ozone table), sun colour from transmittance, IBL rendered from the same sky | sky.js | yes | yes (64 px cube) |
| Specular anti-aliasing (normal-variance roughness) | all lit materials | yes | yes |
| Contact occlusion under the car: computed per pixel, the share of the sky the floor pan (a slab 20 cm up) and the car's sides hide, plus a tight dark patch at each tyre (follows the wheels); darkest under the middle, half gone at the sills, no outline; weaker beside the car in sunshine; drawn 14 cm (36 cm between the wheels) nearer in depth so road bumps and ruts cannot cut wedges out of it; blended for the display's gamma on Quest | car, look.js makeContactShadow | yes | yes |
| Height fog + aerial perspective + sun in-scatter | all materials (fog chunk) | yes | yes |
| AgX tone mapping | renderer | yes | yes |
| GTAO, bloom, SMAA | post chain | yes | no (baked AO instead) |
| Road parallax from scan height, with stone contact shadows (march toward the sun) | road shader | < 16 m, 12 + 5 taps | < 16 m, 12 + 3 taps |
| Road cross-section relief: wheel lanes, centre windrow, edge berms, snow bank (vertex displacement of the 41-column LOD 0 ribbon, slope-bent normal, 4-step sun occlusion per vertex; render only, physics keeps the deck) | chunk.js ribbon, road shader | < 60 m | < 60 m |
| Per-surface relief (m): gravel windrow .06 / berm .11 / lanes .02; mud .06 / .11 / .07 + standing water; snow lanes .06 + bank .34; sand .05 / .10 / .035; tarmac ~0 | materials.js PRF | yes | yes |
| Loose stones / snow clumps / mud clods as real instanced geometry on the relief (hash per road sample) | fx.js RoadBits | -10..+34 m | -10..+34 m |
| Tyre tracks as grooves (sun-lit / shadowed walls, rims, tread floor; multiplied onto the road) | fx.js | yes | yes |
| Snow / ice sparkle (sun glints on hashed crystal facets, faded below ~1 px) | road + terrain shaders | < 18 m | < 18 m |
| Mud always wet: glossy film, water in the lanes (level, env-map reflection + Fresnel) | road shader | yes | yes |
| Ground: 8 scanned sets per biome in 2 texture arrays, K heaviest per pixel, height blend | terrain shader | K = 3 | K = 2 |
| Anti-tiling: noise-indexed offset + rotation, variance-preserving blend (terrain, road > 9 m) | terrain, road | 2 taps / layer | 2 taps (road loose layer 1) |
| Distance macro: dominant set at 1/8 scale as a ratio, fbm tone / moisture 6-400 m | terrain shader | yes | yes |
| Verge ribbon: exact shoulder / ditch / bank-toe cross-section, ragged road edge (discard) | chunk.js, road shader | LOD 0 / 1 | LOD 0 / 1 |
| Specular occlusion per layer (litter, moss, grass keep little sheen; wet / water full) | terrain, road | yes | yes |
| Foliage translucency, wind | foliage shaders | yes | yes |
| Octahedral impostors: every tree kind's 8 x 8 atlas in one texture array, all far trees in one instanced draw, per-instance (layer, visibility); visibility hides trees a near band draws as a model (the old blurry blob inside every near tree); sun specular cut to 20 % (no frost from above) | veg.js, vegpool.js | 1 draw | 1 draw |
| Horizon terrain (coarse, on a world-fixed grid so rebuilds do not shift it; canopy raised by the stand's mean tree height from the tree field's own fields (chunk.js standCanopy, cover-weighted, per-vertex crown jitter); ground with macro tone (value noise 25-400 m), dark rock on steep ground broken by noise and strata, never under a closed stand; canopy dark conifer green (lighter deciduous patches) with a crown speckle fading below 1 px; crown fringe: the sheet at 0.92 x stand height plus a second draw of the forested cells within 3 km at 1.1 x, cut to crown discs on a 4.5 m jittered grid (hard cut, no alpha to coverage: alpha < 1 in the XR eye buffer composited as light dots), each crown its own conifer tint and a rounded shade, no specular, cell doubling where a crown would be under ~3 px wide; not drawn inside the far-band handover of the radius streamed in that direction) | handover band, then to the horizon | 9 km | 4 km |
| Far-forest handover (veg.js, viewcone.js viewBand): impostors dither out over [R - 150, R - 70] m (0.7 R .. 0.86 R for a short radius) of the radius R streamed in that direction (32 azimuth bins measured from the drawn chunks, never past a missing one) while the horizon canopy rises over the same band; small trees (< 13.6 m, half of them, by position hash) dither out per tree from 0.9 x the LOD 2 ring on, 0.55 x that beside the view | vegpool.js, veg.js, chunks.js | ahead ~1300 m | ahead ~630 m |
| Forest structure (round 2, src/gen/chunk.js treeField): stands with 15 m groups, gaps and 70 m clearings, stand age (young dense pole stands, old stands with big trees, snags, fallen wood), trees lean downhill on slopes, light-loving regrowth of young trees / bushes on the road cut, grass only where light reaches the floor | generation | yes | yes |
| Tree shade baked into the terrain AO from the same tree field: contact darkening at each trunk base (LOD 0), drip-line shade (LOD 0 / 1) | terrain aAux.y | yes | yes |
| Forest-floor decals (litter kind): needle-duff ring at every trunk, needle / leaf litter and moss patches under canopy, oriented to the slope (ambientCG scans, tools/build_veg_litter.mjs) | < 55 m | 1 draw | 1 draw (< 27 m) |
| Aerial perspective in steps: light haze (clear / overcast) thinned to 0.5 for scenery and Rayleigh x4.5, so each farther tree line is bluer / paler and the last ridges stay a silhouette against the sky (sky dome keeps the full haze) | fog chunk | yes | yes |
| Instancing per chunk, chunk LOD rings, frustum culling | vegetation | yes | yes |
| View-direction budget (viewcone.js): one budget direction follows the camera (desktop) / head (VR), snapping once 10 / 8 deg away; forward cone (+-60 deg desktop, +-75 deg VR, 30 deg taper) streams to q.view x viewFwd with chunk LOD distances x 0.72 (LOD 1 ground and the road ribbon reach ~1.4 x farther), beside 0.55 x q.view and LOD x 1.5, behind only the near ring (Quest 208 m, PC 300 m: the mirrors, shadows toward the sun); tree model bands / 1.6 beside, / 2 behind; LOD hysteresis 10 %, a live chunk kept to 1.12 x the radius | chunks.js, vegpool.js, veg.js | ahead 1375 m | ahead 700 m |
| Forest occlusion (vegpool.js): 4 m density grid per chunk (crown size x opacity: spruce .85, birch .55, snag .2); rays from the eye to each tree (middle, top, both crown edges) give the rows in front (optical depth); near trees behind > full rows become impostors, any tree behind > cull rows is not drawn; the far band is re-tested in a time-sliced sweep | near bands + far impostors | impostor past 2.6 rows, no cull | model only in the first 1.1 rows (past 15 m); cull only if every ray incl. the tip is under >= 2.4 rows (crowns as cones: rays near the tops count less; tip above the eye: x1.5), hysteresis 1.1 / 0.8, 0.5 s fade both ways, within 200 m, 1 ms sweep; tree states survive chunk LOD changes |
| Screen-size tree LOD: the band distance scales with tree height (14 m reference, clamped) so small trees drop LOD sooner | vegpool.js | 0.6-1.6 | 0.85-1.6 |
| LOLIPOP trees: bark and foliage merged into one geometry and one material per LOD (bark flag per vertex), one draw per kind and band. Quest: lighter index buffers over the pack's LOD vertices (tools/build_veg_lolipop_quest.mjs -> quest.json / .bin: cards and bark simplified by meshoptimizer, fir card borders locked so crowns keep their cover; near tier ~55 % of LOD1, mid tier ~55 % (firs) / ~30 % (birches) of LOD2) | lolipop.js | pack LODs | q0 / q1 |
| Ground-cover thinning past the first band (every 2nd grass / shrub kept, scaled up to keep cover); Quest far band of grass / ferns / shrubs / dead trees draws simpler index buffers over LOD1 (props_quest.*: grass blades 4 -> 2 triangles, fronds ~45 %), full-blade grass only within ~6 m, dead-tree twig LOD0 within ~19 m | vegpool.js, veg.js | no | 50 %, simpler far band |
| Static impostor band (per-chunk blocks in one shared buffer, only arrivals / removals / visibility ranges upload; shader hides what the near bands draw), shader warm-up of every band / shadow-depth variant during loading, one chunk build per frame | vegpool.js, veg.js, look.js, chunks.js | yes | yes |
| Texture sizes | WebP 1024 hi / 512 lo, KTX2 when toktx is available | hi | lo |
| Mirrors: one rear camera into a shared target; on Quest the target is flagged like the XR target (tone-mapped, sRGB-encoded RGBA8) so its draws reuse the main pass's shader programs (no mid-drive compiles); near bands hidden, impostors for the trees | mirrors.js | 512 x 256 half-float, every frame | 256 x 128, every 3rd frame, view 260 m, trees < 120 m |
| Car draw calls: wheels instanced (one draw per tyre / rim / disc kind for all four), the five cockpit controls ride in the interior's draw (per-vertex part tag, pivot matrices in the vertex shader), pacenote book 3 meshes | carModel.js, controls.js, driver.js | yes | yes |
| Car shadow proxy: the LOD1 hull (paint, body, interior) plus a floor pan and the two mirror glasses (no sun through the car onto the road) merged into one shadow-map-only draw + LOD1 tyres instanced; the full model casts nothing (crew still casts) | carModel.js, look.js addShadowOnly | yes | yes |
| Cockpit view: only the exterior triangles visible from the seat (head box covering seat adjustment and head movement, precomputed in tools/build_cockpit_vis.cjs -> assets/cars/<id>_cockpit.json); wheels, underside and engine bay not drawn. Chase view: LOD1 cabin and steering wheel | carModel.js setView | no | yes |
| Far terrain blocks: LOD 2 / 3 chunks drawn as one mesh per 4 x 4 chunks (fixed slot per chunk, slot + compact index uploaded as ranges, pooled); near chunks built while driving upload ~110 KB per frame through an empty-range uploader mesh and swap in when complete | chunks.js | yes | yes |
| Dust / snow-powder plume: lit instanced billboards (world-space corners so the shadow and fog chunks work), puff normals + density from a DataTexture atlas, wrapped diffuse + Henyey-Greenstein forward scatter, cascade shadows on the cloud, back-to-front sort, near-camera fade; wake-carried then drifts with the wind, grows and thins | fx/dust.js, fx.js | ~525 puffs | ~144 puffs, life x0.6, rate x0.55 |
| Glass (all windows, lamp covers: one material): opacity and reflection kept apart, alpha = 1 - (1 - tint)(1 - Fresnel), colour = (tint x diffuse + reflection) / alpha, so clear glass still mirrors sky and trees (~8 % straight on, all at grazing angles); tint by window (windscreen .1, front doors .34, rear screen .58, rear doors .66); on Quest (blended after tone mapping) bright reflections also raise alpha; the sliding vent's scoop is clear plastic (darker seen edge on), its rails smoked plastic, its knob folded away (the GLB has no inner pane, so from the seat it hung in the air); on PC the panes seen from outside are in the depth buffer, so ambient occlusion does not darken their reflections by the cabin behind them | carModel.js glassDirt | yes | yes |
| Glass dirt: one central wiper arc swept clean, thin film and dried droplets outside it and a rim of muck along its edge, side windows dirtier low down and toward the back, the tail pane dirtiest; forward-scatter glare into the sun; from inside the cabin the glass is nearly invisible except for the dirt | carModel.js glassDirt | yes | yes |
| Racing line: curvature-smoothed offset texture (uLine) shifts the wheel lanes / windrow to the inside of corners; corner-cut dirt dragged onto tarmac / gravel on the inside, ragged edge wider there | materials.js setRoadLine, fx.js RoadBits | yes | yes |
| Brake-disc heat: per-wheel temperature from brake torque x wheel speed, blackbody glow on the friction ring above ~520 C | carModel.js discGlow | yes | yes |
| Anti-lag / backfire flame: additive crossed quads + disc at the exhaust, ~0.11 s per bang (hooked to the audio bangs) | carModel.js exhaustFlame | yes | yes |
| Stage dressing: timber stacks (procedural logs, bark + end grain with rings / cracks / paint marks, snow on top), pole lines with sagging wires, loose-chippings / danger signs, no-spectators boards at severe corners | stage/dressing.js | yes | yes (wires d 360 m, no shadow) |
| Wetness from src/car/grip.js (the tyres' water film, soaking in over the stage): U.uWet = st.water, U.uPudFill from the soak (fx/weather.js) | road, terrain, trees, car | yes | yes |
| Wet road: pores darken, then a water film fills the low texels and the wheel lanes first (thin film: the macro texture pokes through), roughness ~0.045, flattened normal, no specular occlusion under water; ruts of loose roads hold water | road shader | yes | yes |
| Corridor reflection: reflected rays within ~15 deg of the road's direction are lifted above the env map's treeline ring, so the wet road / puddles mirror the open sky over the road ahead, stretched toward the viewer (no screen-space / planar pass) | road shader (roadIBL) | yes | yes |
| Puddles = grip.js puddleAt (base factor per road sample and side packed into the racing-line texture B / A with grip's own line), filled by the soak, noise-shaped, soaked darker rim, level mirror (roughness 0.02), two layers of rain rings + drop crowns (< 16 m) | road shader | yes | yes |
| Overcast / rain sky: CIE overcast brightened toward the hidden sun (glow mean divided out, so irradiance / exposure unchanged; gives the IBL a soft direction), two drifting cloud-deck layers (dark cores, bright thin gaps), baked into the env map too | sky.js | yes | yes |
| Sun glare in the dome (core + two halos, cut by anything in front of the sky) | sky.js | 0.5 (bloom adds) | 1 |
| Rain: camera-facing streak quads stretched by the drop's motion relative to the camera over ~20 ms (slant at speed), >= 1.2 px wide with energy-conserving alpha, soft across, lit by the sky irradiance, tone-mapped | fx/weather.js | 5000 | 1500 |
| Windscreen rain: drops (hash cells, more the longer since the blade passed, stretched up by airflow at speed, dark rim / bright inverted-sky core), one wiper blade sweeping the arc (1.5 s cycle) | carModel.js glassDirt | yes | yes |
| Dirt on the car: one 256 px tileable texture made at load (fine droplets, clods, soft film, grain; histogram-equalised, so a threshold covers an exact share of the surface; edges widen with the pixel size, no shimmer), laid on the box plane the surface faces (3 fetches). Where it lands follows the wheels: fans thrown back and up behind each axle, the tail in the wake, arch lips, sills, lower nose; bonnet, roof and glass line stay clean; the film runs in streaks. A stage starts washed (.12) with the stage's own dust; per surface: colour, rate and clod brightness (snow: grey salt film with white powder, never brown) | src/car/grime.js, carModel.js addDirt / DIRT | yes | yes |
| Wheels' dirt sits in the wheel's own frame (turns with it): tyres stay black rubber with dust (snow) packed in the grooves and on the shoulders and scrubbed blocks, rims film over from the lip inward | carModel.js GRIME | yes | yes |
| Panel gaps: the turned-in edge strips of the shut lines (narrow triangles with another panel's edge right in front of them) are found once at load and drawn dark, without coat | src/car/gaps.js | yes | yes |
| Paint: white is 0.75 (not paper), coat F0 .06; the sky light a panel gets depends on where it is and faces (tree walls beside the road, ground beside and under the car, wheel arches), so doors shade from shoulder to sill without an occlusion pass | carModel.js carSky | yes | yes |
| Cabin: black flocked dash and trim ~3 % grey with a fine grain and a fuzz toward grazing angles, painted cage satin with small chips; light comes in through the glass (faces turned to it lit, footwell and seat bottoms dark) | carModel.js cabinLook | yes | yes |
| Gloves: knitted back, suede palm, sewn seam, creases (procedural, fixed to the bind pose, fades with distance); each finger closed onto the rim tube at 9 and 3, thumb hooked over it | src/people/hands.js | yes | yes |
| Wet car: dirt soaks darker and glossy, clear-coat beads (close up, faded below ~2 px) | carModel.js addDirt | yes | yes |
| Car reflections (paint, glass, chrome; no extra pass): the reflected ray meets the ground at the wheels (road or verge by where it lands, darker under the floor pan, the wet road mirroring the sky by Fresnel) or the wall of crowns beside the road, else the env map with rays along the road lifted over its treeline ring (the open sky ahead / behind); rough surfaces keep the env map | carModel.js carIBL | yes | yes |
| Road mirrors the car: the road's reflected ray is tested against two boxes in the car frame (body, cabin), within 20 m; shows in the wet film and puddles | road shader (roadIBL carBox) | yes | yes |
| Tyre detail (LOD0 tyres): staggered gravel tread blocks with dark rough grooves and a bump from the block edges, lugs wrapping over the shoulder, outer sidewall moulding ribs and the bead ring; normals from the tyre's own section (the GLB's are broken at the tread); fades to the mean below ~3 px | carModel.js tyreDetail | yes | yes |
| Wet trees: bark ~50 % darker and glossier, needles / leaves ~16 % darker (veg / lolipop snowify hook) | veg.js, lolipop.js | yes | yes |
| Headlamps on the world (no three.js lights: one global `lights_fragment_begin` patch, uniforms per frame): low beam with a sharp cutoff 0.57 deg down on the oncoming side and the 15 deg near-side kick-up, hot spot under the cutoff, foreground tail, ~1 % stray light above; high beam; light bar (flood) / pod (pencil + driving) from the lights upgrade (reach x lightRange); candela / d^2 x N.L x the surface's own BRDF (GGX: the wet road shows the lamps' streak, specular widened to roughness 0.16); tail / brake lamps light the road behind red. Skipped when the lamps are dark or invisible against the ambient (daylight: one uniform branch) | src/render/lamps.js, all lit materials | 2 emitters, player + nearest other car | 1 emitter at the lamps' midpoint, player only |
| Lamp glass: in the head lamp the burner is the hot core and the reflector shows it facet by facet (only where it mirrors the burner toward the eye) on a glow that falls off with the distance, so a lit lamp keeps its form by day; lens brightness is held at 60 x display white, so the bloom at night's exposure stays a glow; tail lamp mouldings glow by texel (red plastic), brake lamps ~20x the tail level (~60 ms rise); lights-upgrade bar / pod as one extra draw with glowing lenses | src/car/lamps.js | yes | yes |
| Lamp glare: one additive quad per lamp (one draw per car), Stiles-Holladay veiling glare 0.003 E / theta^2 from the lamp's own pattern toward the eye, sized to where it drops under what the exposure shows (a lamp facing away costs nothing), depth-tested (shows in the mirrors, hidden by trees and crests; the quad's lower edge counts as nearer, so the road in front does not cut it off) | src/car/lamps.js | yes | yes |
| Beam in the air (fog, rain, snow): a frustum volume in front of the lamps, single scattering along each view ray in angle space (8 samples per lamp, HG phase), cut at the road plane | src/car/lamps.js | yes | no |
| Rain / snow / dust lit by the lamps (rain and snow per vertex, dust per pixel) | fx/weather.js, fx/dust.js | yes | yes |
| Night sky: moonlit single-scattering sky, airglow, stars (hashed cube-face cells, hidden by cloud), the moon's disk with maria | sky.js | yes | yes |
| Night vision: mesopic / scotopic shift in the tone mapper (below ~3 cd/m2 colour fades to a blue-grey rod response); exposure adapts to the own lamps (0.5 s) and back to the moonlight (4 s) | look.js | yes | yes |
| XR render target: fixed foveation, framebuffer scale (three r170 has no multiview; vr.js raises foveation when frames run late) | quality.js, vr.js | 0, 1.2 | 1, 0.9 |

## Light model (src/render/sky.js, look.js)
- Sun direction from the seed (elevation 24-44 deg on clear days). One atmosphere model gives the sun's colour at the
  ground, the sky radiance, the fog / aerial-perspective colours and the environment map, all in one unit system
  (a directional light of intensity E gives irradiance E). Clear-sky sun : sky irradiance on flat ground comes out at
  ~4-7 : 1 for those elevations; overcast keeps 3-25 % of the sun and ~0.3x the clear-day total.
- Exposure is metered from that total irradiance with partial adaptation (exponent 0.75: rain still reads ~0.3 EV darker than sun).
- Shadow cascades: each is the bounding sphere of a view-frustum slice (desktop camera or the XR union frustum),
  so its texel size never changes when you turn, and its centre snaps to whole texels in light space (checked:
  a fixed world point keeps the same sub-texel position while the camera moves and turns). Light 0 is the sun,
  cascade lights 1..n are dark; the patched `lights_fragment_begin` picks the finest cascade per fragment and blends
  across a 6 % border band. Every material gets it automatically (no per-material setup).
- Caster sets: vegetation is instanced per chunk / pool and frustum-culled for the camera, so each cascade draws
  compact copies of only the casters inside its light-space footprint (rebuilt as it moves; coarser cascades use the
  next LOD, Quest the cheapest), taken from the vegetation pool's unculled band lists, so trees behind or beside the
  camera still shade the road. Quest numbers at the start of seed 1977 (forest, chase cam): main pass 193 calls /
  0.76 M tris; cascade 0 128 calls / 0.25 M; cascade 1 (every 2nd frame) 105 calls / 0.38 M.
- Car square (light 0 when q.carShadow > 0): the car alone, in a 6.6 m square snapped to whole texels, rendered every
  frame and multiplied onto the frustum cascades' result; the frustum cascades leave the car out. Quest, seed 1977 km 4
  chase (headless, per frame incl. lazy cascades): shadow passes 82 -> 53 calls, 0.31 -> 0.20 M tris; car square 8 calls / 0.07 M.
- Headlamps (src/render/lamps.js, src/car/lamps.js, src/car/lights.js): candela in the scene's units (1 lux = 6 /
  128 000). Low beam 25 000 cd hot spot (250 lux at 10 m, ~2 lux on the road at 20 m: grazing), high beam 70 000 cd,
  aux (bar / pod) (lightRange^2 - 1) x the high beam, tail 6 cd, brake 80 cd. Lens luminance ~0.85 / 1.3 Mcd/m2
  head, 1500 cd/m2 tail, 30 000 cd/m2 brake (bright red by day too). The world pass is gated by how much 250 lux
  shows against the scene's irradiance (off by day, also in daytime rain; fading in around dusk in rain, full at
  night). Auto on when the sun is under 12 deg, in rain / fog / snow and at night (other players' cars follow the same
  rule); L / H, pad d-pad up (hold: high beam), VR left stick forward (hold: high beam).
  Cost: no lamp lit: one uniform branch per lit fragment. Lit: ~20 ALU (world position, frame) + per emitter the
  pattern (4-9 exp) and one RE_Direct, skipped behind the lamp, past 600 m, on back faces and under 1e-9;
  Quest evaluates one emitter (the midpoint, doubled) for one car. Draws: +1 per car (glare), +1 with a light bar /
  pod (+1 its glare), +1 the beam volume (PC in fog / rain / snow).
- Night ('Night' time of day: LOOK.night; the stage and its seed are unchanged): the key light is a bright moon
  (~0.4 lux on flat ground, 34 deg up, opposite the seed's sun), the same sky model lit by it (x 2.7e-6, a little
  redder) plus airglow (~2e-4 cd/m2 at the zenith, van Rhijn toward the horizon); hand-tuned absolute terms (foliage
  translucency) scale with it (uLightK). Metering: day exponent 0.75, night 0.85 (the eye adapts further), floor 0.05
  lux, + 1.5 lux while the own lamps are on (the lamp-lit road ~-2 EV, the moonlit forest beside it ~-4.5 EV; lamps off
  it fades back in to ~-2.5 EV over ~4 s).
- Bench for quick checks: `tools/lighttest.html?cam=near|far|top|low&sun=<elev>,<az>&weather=..&real&wet=1&terrcast`
  (the game's sky / look / road / terrain on a small scene, seconds instead of a full stage load).

## How it is checked
`?auto&quality=pc|quest&nocount&at=<metres>` places the car on the stage. Screenshots at fixed spots are
compared with real photos of forest gravel stages; any area that reads fake is a bug.
