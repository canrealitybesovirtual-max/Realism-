# Asset inventory

All sources are Poly Haven, CC0 1.0 (public domain: commercial use, no attribution required; authors listed anyway). Fetched by tools/fetch_assets.mjs, built by tools/build_textures.py and tools/build_models.mjs. Sources (2k JPG, full models) live in assets-src/ (git-ignored); runtime files in assets/.

Searched and compared: Poly Haven, ambientCG, Sketchfab (mostly CC-BY / non-downloadable, so skipped for licence simplicity), Quixel (licence forbids redistribution in a public web build), CGBookcase. Poly Haven won on licence, completeness (diffuse + GL normal + ARM per set), real-world scale metadata and an API that makes the fetch reproducible.

| id | kind | use | authors | source | runtime |
|---|---|---|---|---|---|
| gravel_road | texture | road surface: gravel stages | Amal Kumar | 2k JPG, 2 x 2 m | WebP 1024 (hi) / 512 (lo) |
| rocky_gravel | texture | road shoulder, loose stones | Dario Barresi, Dimitrios Savva | 2k JPG, 1.81 x 1.81 m | WebP 1024 (hi) / 512 (lo) |
| worn_asphalt | texture | road surface: asphalt stages | Amal Kumar | 2k JPG, 2 x 2 m | WebP 1024 (hi) / 512 (lo) |
| muddy_tracks | texture | road surface: mud stages, ruts | Amal Kumar | 2k JPG, 2.25 x 2.25 m | WebP 1024 (hi) / 512 (lo) |
| snow_02 | texture | terrain + road: snow biome | Rob Tuytel | 2k JPG, 2 x 2 m | WebP 1024 (hi) / 512 (lo) |
| forest_ground_04 | texture | terrain: forest floor (needles, soil) | Rob Tuytel, Rico Cilliers | 2k JPG, 3.15 x 3.15 m | WebP 1024 (hi) / 512 (lo) |
| leafy_grass | texture | terrain: grass | Charlotte Baglioni | 2k JPG, 2 x 2 m | WebP 1024 (hi) / 512 (lo) |
| mossy_rock | texture | terrain: moss on slopes | Rob Tuytel | 2k JPG, 3 x 3 m | WebP 1024 (hi) / 512 (lo) |
| rock_face | texture | terrain: cliffs / steep slopes | Greg Zaal, Dario Barresi | 2k JPG, 2.38 x 2.38 m | WebP 1024 (hi) / 512 (lo) |
| red_sand | texture | terrain + road: desert biome | Rohit Seervi | 2k JPG, 3.00 x 3.00 m | WebP 1024 (hi) / 512 (lo) |
| brown_mud_02 | texture | terrain: ditches, mud countryside | Rob Tuytel | 2k JPG, 1.30 x 1.30 m | WebP 1024 (hi) / 512 (lo) |
| fir_tree_01 | model | bark + twig textures only (D-4) | Rob Tuytel, Rico Cilliers | 7853731 tris | see LODs below |
| boulder_01 | model | large roadside boulders | Rico Cilliers | 123976 tris | see LODs below |
| rock_07 | model | medium rocks | Jenelle van Heerden | 27830 tris | see LODs below |
| rock_09 | model | medium rocks | Jenelle van Heerden | 23280 tris | see LODs below |
| rock_moss_set_01 | model | mossy rock clusters | Kless Gyzen | 63127 tris | see LODs below |
| tree_stump_01 | model | stumps | Rob Tuytel | 41046 tris | see LODs below |
| dead_tree_trunk | model | fallen logs | Rob Tuytel | 101802 tris | see LODs below |
| fern_02 | model | ferns | Rob Tuytel, Rico Cilliers | 6232 tris | see LODs below |
| shrub_03 | model | bushes | Rico Cilliers | 16955 tris | see LODs below |
| dry_branches_medium_01 | model | forest debris | Rico Cilliers | 16803 tris | see LODs below |
| misty_pines | hdri | IBL: forest | Greg Zaal | 1k HDR | 1k HDR (IBL only) |
| snowy_forest | hdri | IBL: snow | Adrian Kubasa | 1k HDR | 1k HDR (IBL only) |
| kloofendal_overcast | hdri | IBL: mountain / mud / wet | Greg Zaal | 1k HDR | 1k HDR (IBL only) |
| drakensberg_solitary_mountain | hdri | IBL: desert | Dimitrios Savva, Jarod Guest | 1k HDR | 1k HDR (IBL only) |

https://polyhaven.com/a/<id> is each asset’s page.

## Model LODs (tools/build_models.mjs)

| id | | | LOD0 KB | LOD1 KB |
|---|---|---|---|---|
| dead_tree_trunk | | | 663 | 192 |
| dry_branches_medium_01 | | | 296 | 143 |
| fern_02 | | | 124 | 52 |
| rock_07 | | | 145 | 44 |
| rock_09 | | | 139 | 45 |
| rock_moss_set_01 | | | 413 | 119 |
| shrub_03 | | | 178 | 70 |
| tree_stump_01 | | | 287 | 81 |

Triangle budgets: rocks 1.4k / 350, moss rock set 3k / 700, stump 1.8k / 450, fallen log 2.6k / 700, fern 3k / 1.2k, shrub 3.5k / 1.2k, branches 2.7k.

## Derived
- needles.webp: the fir_tree_01 twig scan keyed to alpha (high-pass + darkness mask), four sprays in a 2 x 2 atlas, colour bled into transparent texels.
- bark_*: fir_tree_01 bark set.

## Ground layers (step 4: src/render/materials.js terrainMaterial, tools/build_textures.py --ground)
All Poly Haven, CC0 1.0. Packed per set into `g_<id>_c` (albedo: shading blotches over 1/12 tile flattened so the
anti-tiling cannot show them, colour pulled toward a northern-forest palette) and `g_<id>_n` (normal x / y re-centred on
flat + displacement height), WebP 1024 hi / 512 lo; the runtime stacks the 8 sets of a biome into two texture arrays.
Metadata (tile metres, authors, mean colour) in assets/tex/ground.json.

| id | slot use | authors | tile |
|---|---|---|---|
| forrest_ground_03 | needle / cone litter under spruce and pine | Rob Tuytel | 2 m |
| forest_leaves_02 | feather-moss carpet, twigs | Rob Tuytel | 3 m |
| sparse_grass | mountain dry grass | Amal Kumar | 2 m |
| turf | grass ground of every green biome | none: painted by `python3 tools/build_turf.py` (this project) | 2 m |
| stony_dirt_path | bare soil on fresh cut banks | eye-candy.xyz | 2.17 m |
| mud_forest | wet ditch bottom | eye-candy.xyz | 2.35 m |
| brown_mud_rocks_01 | shoulder: loose stones in soil, scree | Rob Tuytel | 1.3 m |
| mossy_rock | rock with lichen on cuts (forest, tarmac, mud) | Rob Tuytel | 3 m |
| rock_boulder_dry | rock (snow, mountain) until rock_face took its place there (its relief is itself blurred); file kept | Dimitrios Savva, Rico Cilliers | 1.8 m |
| snow_02, snow_03 | snow cover, dirty ploughed verge snow | Rob Tuytel | 2 m |
| grass_ground, forest_ground_04 | lawn (no longer used: no blades in it, replaced by turf), dry soil | Charlotte Baglioni; Rob Tuytel, Rico Cilliers | 2.51 m, 3.15 m |
| leafy_grass, brown_mud_02 | countryside grass, soil | Charlotte Baglioni; Rob Tuytel | 2 m, 1.3 m |
| red_sand, sandy_gravel_02, dry_ground_rocks, rock_face, rocky_gravel | desert (rock_face: snow and mountain too) | Rohit Seervi; Dario Barresi; Rob Tuytel; Greg Zaal, Dario Barresi; Dario Barresi, Dimitrios Savva | 3 / 2.53 / 4 / 2.38 / 1.81 m |
| lichen_rock | fetched, not used (reads as bark at a distance) | Rico Cilliers | 2 m |

Road sets used with rotated anti-tiling copies have their normal maps re-centred (`build_textures.py --road`).
Real-photo references for the palette and road look (Wikimedia Commons, comparison only, not shipped):
"Nastola - road in forest", "Road in forest2", "Hillatie", "Lasikyläntie" (CC BY-SA 3.0), "Tylö" (CC0),
"Kuninkaantie Summassa (2)" (CC BY-SA 4.0).

## Not done
- KTX2 / Basis: no `toktx` / `basisu` in this environment. The loader path (KTX2Loader + vendored transcoder) is ready; run toktx on assets/tex to switch. WebP keeps download small but not GPU memory.
- boulder_01 rejected (66k tris, does not simplify).

## Uploaded photogrammetry (CC-BY 4.0: attribution required)
By SPLEEN VISION (https://sketchfab.com/spleen.vision), CC-BY 4.0:
- "detailed gravel" https://sketchfab.com/3d-models/detailed-gravel-85943973a9774c0dbf4db3be9de0005f -> scan_gravel (0.75 m tile, 37 mm relief): gravel road surface, shoulders. Changed: the relief of the single chippings (normal, height) is rebuilt from the photo, stone by stone.
- "muddy road with tire tracks" https://sketchfab.com/3d-models/muddy-road-with-tire-tracks-23de5f8d88ee42308d53eaae4accaf43 -> scan_mud (1.29 x 2.15 m, 126 mm relief): mud surface, tyre tracks run along the road.
- "long detailed country road" https://sketchfab.com/3d-models/long-detailed-country-road-9caebdd975ed4d5d85fcc747406a96d6: covered strip only 0.3 m wide in top view, not used.
"Race Track: Forest Loop Raceway" by Nicholas-3D (CC-BY 4.0): a concept image only; used as the mood reference for the wet tarmac biome.
Pipeline: copy the GLBs to assets-src/scans/, open tools/bake/bake.html through a local server (top-down colour + height render), then python3 tools/build_scans.py [names] (SCANS=folder with the bakes, default assets-src/scans).
These credits must appear in the game's credits screen.

## Vegetation research, step 1 (Dec 4; sources in assets-src/veg/, git-ignored; nothing in assets/ yet)
Contact sheet: assets-src/veg/contact_sheet.jpg (rendered by tools/vegsheet.html, neutral daylight + sun shadow, AgX).
Rule applied: no stylised / low-poly / AI-generated meshes; Blendkit "Royalty Free" assets are NOT usable (their terms forbid shipping open-format models a player can extract, i.e. any web GLB); only Blendkit CC0.

| local dir | what | source | author | licence | tris | notes |
|---|---|---|---|---|---|---|
| ph_pine_tree_01 | 3 Scots-type pines, real needle geometry | https://polyhaven.com/a/pine_tree_01 | Rico Cilliers, Rob Tuytel | CC0 | 17.2M (958 MB) | photoreal; source for baked branch cards + octahedral impostors only |
| models/fir_tree_01 | 3 firs | https://polyhaven.com/a/fir_tree_01 | Rico Cilliers, Rob Tuytel | CC0 | 7.0M | same use |
| ph_fir_sapling, ph_fir_sapling_medium, ph_pine_sapling_small | young conifers | polyhaven.com/a/<id> | Rob Tuytel, Rico Cilliers | CC0 | 433k / 1.53M / 398k | bake to cards / impostors |
| ph_grass_medium_01/02, ph_grass_bermuda_01 | scanned grass clumps (alpha cards) | polyhaven.com/a/<id> | Rob Tuytel, Rico Cilliers | CC0 | 0.5-1.5k per clump | 1k glTF ships diffuse without alpha: *_rgba.gltf uses diff+alpha PNG merged; dry_diff variant exists |
| ph_fern_02, ph_nettle_plant, ph_weed_plant_02, ph_dandelion_01, ph_periwinkle_plant, ph_shrub_01/02/04, ph_moss_01 | ground cover | polyhaven.com/a/<id> | Poly Haven team | CC0 | 0.2k-31k | check real-world scale per variant |
| ph_tree_stump_02, ph_dead_tree_trunk_02, ph_pine_roots, ph_root_cluster_01/02, ph_single_root, ph_rock_moss_set_02, ph_stone_01 | forest props | polyhaven.com/a/<id> | Poly Haven team | CC0 | 50k-340k | decimate (build_models.mjs) |
| ph_wild_rooibos_bush, ph_didelta_spinosa, ph_namaqualand_boulder_02, ph_namaqualand_stones_01, ph_dead_quiver_branch_01 | desert scrub / rocks | polyhaven.com/a/<id> | Poly Haven team | CC0 | 15k-417k | desert biome |
| bk_small_photoscanned_tree_02 | photoscanned dead tree 2.5 m | https://www.blendkit.com/asset-gallery-detail/e8a296ed-99e1-4312-8c51-2a0bf23c7f27/ | Joshua Whitney | CC0 | 61k | Draco: use *_dec.glb |
| bk_large_log, bk_pine_log_03 | photoscanned logs | blendkit 4de77d24-c88c-4624-9060-250600381406, bd32e89c-aa37-4b26-bbae-7105c08bf212 | Joshua Whitney | CC0 | 35k / 7.7k | |
| bk_debris_twigs | stick / twig debris | blendkit b18868f0-2fd3-45cd-9ee8-b165e47d29c9 | PBRPX | CC0 | 2.2k | ~30 more PBRPX CC0 "Debris and twigs" / "Tree bark debris" variants exist |
| bk_high_grass_clump | grass clump | blendkit 973a530c-c5bc-4035-80ab-89cf35a83562 | Slinc_HD Janzen | CC0 | 1.2k | modelled at 0.1 m, scale x8; yellowish |
| acg/Foliage001-008, PineNeedles001, LeafSet0xx | photographed blade / needle / leaf atlases (colour, normal, opacity, roughness) | https://ambientcg.com/view?id=<id> | ambientCG (Lennart Demes) | CC0 | n/a | for building grass cards; contact_sheet_acg_atlases.jpg |
| freegameui_conifer_kit | 3 conifers, card foliage | https://3d.freegameui.net/en/models/nature-tree-conifer-kit | freegameui | CC0 | 7k | rejected: illustrated (AI-like) sprig atlas, blob crowns |
| vinish_conifers | 12 conifers | https://vinish.dev/free-3d-models/conifers | vinish.dev | CC-BY 4.0 | 4k-50k | rejected: procedural drawn needles, toy silhouettes |
| bk_alpha_trees | 3 crossed-card firs | blendkit 45f8b2c9-08d1-4d0d-b3c5-80713c5b12fd | EB Adventure Photoscans | CC0 | 6 | rejected: flat billboards (renders as dark cards without alpha) |

---

# Stage assets (NEXT.md item 7, Dec 4)

Fetched and processed by: tools/build_extra.mjs (props, the clip library), tools/build_audio.py (audio),
tools/split_codriver.py (co-driver calls), tools/make_signs.py (sign faces), tools/build_prop_textures.py
(ambientCG sets), tools/assetsheet.html + tools/assetsheet.mjs (headless contact sheets),
tools/inspect_assets.mjs (triangle / skin / clip report). Sources live in assets-src/ (git-ignored).
Machine-readable list for the runtime: assets/stage_assets.json. Contact sheets: docs/sheets/assets_*.jpg.
Every GLB passes the Khronos glTF validator with 0 errors; every model was loaded and rendered in
headless Chromium (three r170, SwiftShader) for the sheets.

## Licence summary
- CC0 (no attribution needed): all HDRIs and props (Poly Haven), prop textures (ambientCG), every
  freesound recording except the co-driver take, the sign faces (drawn by us).
- CC-BY 4.0 (credit in the credits screen): co-driver take (SentientMattress), animation library
  mannequin (vinish.dev). Lines are under "Credits" below.
- CC-BY-NC 4.0 (non-commercial, flagged): only the optional second car "Rally Car" (assets/cars/rallycar*.glb).
- Freesound audio is recorded, not generated.

## HDRIs (Poly Haven, CC0): 25 added, 1k HDR at runtime (assets/hdri/<id>.hdr), 2k source in assets-src/hdri/sets
Per biome and time of day (existing four kept: misty_pines, snowy_forest, kloofendal_overcast, drakensberg_solitary_mountain).

| biome | morning | noon | overcast | dusk / night |
|---|---|---|---|---|
| forest | monks_forest | epping_forest_02 | misty_pines (old), niederwihl_forest | sunset_forest |
| snow | snowy_forest_path_01 | snowy_hillside, passendorf_snow | snowy_forest (old), snow_field | winter_lake_01 |
| mountain | rosendal_mountain_midmorning | fouriesburg_mountain_midday | fouriesburg_mountain_cloudy | fouriesburg_mountain_lookout |
| desert | drakensberg_solitary_mountain (old) | goegap | quarry_cloudy | goegap_road |
| tarmac | meadow_2 | rural_asphalt_road | kloofendal_overcast (old) | evening_road_01_puresky, lonely_road_afternoon_puresky |
| mud / wet | approaching_storm (stormy) | kloofendal_48d_partly_cloudy | muddy_autumn_forest | kiara_1_dawn |
| night stage | | | | dikhololo_night |

*_puresky files have a synthetic lower hemisphere (sky only): good for IBL and sky, not as visible ground.

| id | authors | tags | runtime |
|---|---|---|---|
| approaching_storm | Greg Zaal | morning-afternoon, partly cloudy, low contrast | 1565 KB |
| dikhololo_night | Greg Zaal | night, clear, low contrast | 1704 KB |
| epping_forest_02 | Andreas Mischok | midday, partly cloudy, medium contrast | 1732 KB |
| evening_road_01_puresky | Jarod Guest, Sergej Majboroda | sunrise-sunset, partly cloudy, medium contrast, pure skies | 1278 KB |
| fouriesburg_mountain_cloudy | Dimitrios Savva, Jarod Guest | low contrast, morning-afternoon, overcast | 1529 KB |
| fouriesburg_mountain_lookout | Dimitrios Savva, Jarod Guest | partly cloudy, sunrise-sunset, high contrast | 1360 KB |
| fouriesburg_mountain_midday | Dimitrios Savva, Jarod Guest | partly cloudy, midday, high contrast | 1435 KB |
| goegap | Greg Zaal | midday, clear, high contrast, collection: namaqualand | 1329 KB |
| goegap_road | Greg Zaal, James Ray Cock | partly cloudy, high contrast, sunrise-sunset, collection: namaqualand | 1550 KB |
| kiara_1_dawn | Greg Zaal | sunrise-sunset, partly cloudy, medium contrast | 1440 KB |
| kloofendal_48d_partly_cloudy | Greg Zaal | midday, partly cloudy, high contrast, collection: verdant_trail | 1598 KB |
| lonely_road_afternoon_puresky | Dimitrios Savva, Jarod Guest | clear, sunrise-sunset, high contrast, pure skies | 1170 KB |
| meadow_2 | Sergej Majboroda | partly cloudy, clear, high contrast, morning-afternoon | 1516 KB |
| monks_forest | Greg Zaal | morning-afternoon, medium contrast | 1883 KB |
| muddy_autumn_forest | Andreas Mischok | midday, overcast, low contrast | 1850 KB |
| niederwihl_forest | Adrian Kubasa | low contrast, midday, overcast | 1800 KB |
| passendorf_snow | Grzegorz Wronkowski | high contrast, clear, morning-afternoon | 1326 KB |
| quarry_cloudy | Dimitrios Savva, Jarod Guest | partly cloudy, low contrast, morning-afternoon, midday | 1607 KB |
| rosendal_mountain_midmorning | Dimitrios Savva, Jarod Guest | clear, high contrast, midday | 1605 KB |
| rural_asphalt_road | Alexander Scholten | partly cloudy, high contrast, midday | 1448 KB |
| snow_field | Sergej Majboroda | overcast, low contrast, morning-afternoon | 1332 KB |
| snowy_forest_path_01 | Oliksiy Yakovlyev | morning-afternoon, clear, low contrast | 1664 KB |
| snowy_hillside | Andreas Mischok | morning-afternoon, partly cloudy, high contrast | 1572 KB |
| sunset_forest | Andreas Mischok | sunrise-sunset, partly cloudy, low contrast | 1800 KB |
| winter_lake_01 | Sergej Majboroda | sunrise-sunset, partly cloudy, low contrast | 1461 KB |

## Props (Poly Haven, CC0) -> assets/props/<id>_0.glb (near) / _1.glb (far)
Photoscanned / PBR game props for the roadside, barriers and service park. Simplified with meshoptimizer,
WebP textures (LOD0 512-1024 px, LOD1 half), KHR_mesh_quantization (no decoder needed).
Chain-link wire: the Poly Haven alpha map is baked into the base colour, alpha test 0.3, double sided.
modular_chainlink_fence and modular_electricity_poles are kits (several pieces laid out in one file):
pick nodes by name. https://polyhaven.com/a/<id> is each page.

| id | authors | source tris | LOD0 / LOD1 tris | use |
|---|---|---|---|---|
| concrete_road_barrier_02 | Amal Kumar | 23.8k | 2500 / 596 | concrete blocks at junctions, stage closures |
| modular_chainlink_fence | James Ray Cock, Amal Kumar | 89k | 11.1k / 2.5k | spectator areas, service park fence |
| old_tyre | MP | 2.9k | 1400 / 400 | tyre chicanes, stacks at junctions |
| metal_jerrycan_green / plastic_jerrycan | Ulan Cabanilla | 9.6k / 7.3k | 1.6k / 1.2k | service park, marshal posts |
| portable_generator | James Ray Cock | 26.4k | 12k / 3.6k | service park, timing controls |
| plastic_crate_01 | PierreB3D | 18.3k | 10.3k / 10.3k (lattice does not simplify) | spectator seats, service clutter (keep few) |
| metal_trash_can | GurJas Studios | 14k | 3.1k / 0.8k | spectator areas |
| utility_box_01 | James Ray Cock | 4.4k | 1500 / 400 | roadside electrics |
| propane_tank | Slinc | 5.2k | 1500 / 400 | spectator camps |
| Barrel_01 | Jorge Camacho | 2.7k | 1500 / 424 | fuel drums, service park |
| cardboard_box_01 | Rahul Chaudhary | 17k | 800 / 200 | service clutter |
| korean_fire_extinguisher_01 | UM JOORIN | 9.9k | 2.1k / 620 | marshal posts (Korean label on the stand) |
| street_lamp_01 | Josh Dean | 30.6k | 4.2k / 1.1k | village sections (old-town lamp) |
| covered_car | MP | 12.6k | 6k / 1.8k | parked spectator car under a cover |
| wooden_crate_01 | James Ray Cock | 6.6k | 1.3k / 292 | clutter |
| cement_bag | PierreB3D | 844 | 844 / 250 | clutter |
| hand_truck | Mutanzom3D | 13.2k | 2.8k / 638 | service park |
| modular_electricity_poles | James Ray Cock | 106k (kit) | 42k / 18k (kit total) | rural power poles along roads; use single poles |

## Clip library -> assets/characters
| file | source | licence | tris | rig / clips | use |
|---|---|---|---|---|---|
| anim_library.glb | vinish.dev "Mannequin Man" https://vinish.dev/free-3d-models/character-animations | CC-BY 4.0 | 6k (mesh only a carrier) | 65 bones, Mixamo names, 36 clips | the driver's skeleton and clip source (tools/rig_driver.mjs, tools/driversheet.html; driver.js adaptClip plays its clips on the driver rig) |

Rejected for the driver rig: vinish.dev "people" (8 rigged, 14k, CC-BY): faceless mannequin look; Quaternius /
Kenney / KayKit / Vuena characters: cartoon. Grab3D props (finish arch, start gantry, hay bales, cones, tents):
"Lightweight Stylized" mint/pastel look, not photoreal.

## Driver / co-driver (cockpit)
Not found under CC0 / CC-BY as a free download that can be fetched without a login. Needs the owner (below).
The anim_library has "Sitting Idle" for a seated pose; a steering-wheel driving clip needs Mixamo.

## Sign faces (drawn here, CC0) -> assets/signs/<id>.webp (512 px RGBA) + signs.json (size in m, use)
- FIA control boards (0.7 m discs): fia_tc_*, fia_stage_start_*, fia_flying_finish_*, fia_stop_* in yellow
  (warning) and red (control), fia_end_of_zone (beige, three bars).
- Stage chevron boards: chevron_{bw,yb,rw}_{left,right} (board in v 0.25..0.75 of the square texture).
- Hazard boards caution_1..3 (!, !!, !!!).
- Road signs: warn_curve_left/right, warn_double_bend, warn_danger, warn_loose_chippings, warn_deer,
  no_entry, road_closed, no_spectators. Pictograms are simplified, not official artwork.
Wikimedia Commons (public-domain German StVO SVGs) was tried first but rate-limited this machine (HTTP 429).

## Prop textures (ambientCG, CC0) -> assets/tex/props/<name>_{diff,nor,rough}.webp
| name | ambientCG id | use |
|---|---|---|
| tape_red_white | Tape002 (opacity in diff alpha) | barrier tape ribbons |
| tape_yellow_black | Tape001 | danger tape |
| sign_warning_plate | Sign001 | metal sign plate back / blank warning disc |
| straw | ThatchedRoof001A | hay / straw bales built in code |
| plastic_textured | Plastic006 | marker posts, tent poles, barriers built in code |
| rubber | Rubber004 | mats, tyre walls |
https://ambientcg.com/view?id=<id> is each page.

## Audio -> assets/audio/<group>/<name>.ogg (Ogg Vorbis q5, 44.1 kHz, EBU R128 normalised)
All from freesound.org, CC0 unless marked. Files are the freesound high-quality previews (the original
WAV/FLAC download needs a freesound login; previews are the same recordings, ~128-192 kbps). Engine loops
are steady-rpm windows cut from real recordings and crossfaded to loop seamlessly; the rpm in the name is
estimated from the firing frequency (4-cylinder assumption), checked again on the output files.
Engine (2026-12-05, replaces the 1 s loops and the synthesised overrun loops, which repeated audibly):
four grain pools played by src/fx/engine-grains.js (tools/build_audio.py GRAIN_POOLS: every firing cycle
of the take marked by heterodyne tracking of one engine line and labelled with its rpm; levels evened per
cycle, Ogg q6 + a JSON of the marks). Runtime picks random runs of 3-9 cycles near the wanted rpm, so no
loop. grains_on: 814880 sweeps (86.9-88.55, 42.2-46.7, 60.7-62.25, 96.95-100.9, 91.0-93.4, 94.0-95.5,
20.0-22.2 s; 2460-7150 rpm). grains_off (real overrun): the lift-off after the dyno pull in the owner's
496171 (25.6-29.2 s, 5830 -> 1720 rpm under engine braking) and an 814880 lift (4.3-5.4 s). grains_idle:
179668 (40.0-49.0, 31.0-36.3 s) and the 814880 car's idle before its launch (0.05-1.08 s), ~1700 rpm.
grains_cabin: 152661 (2.6-5.5, 6.3-8.4, 9.1-13.8, 14.3-20.6, 21.6-24.8 s; 2220-4240 rpm). The rpm labels
take the strongest line as the firing frequency (2nd order, 4 cylinders), except the dyno take where it is
the 4th order; so the old "1330" window of 814880 is really ~2650 rpm. Kept as the no-AudioWorklet
fallback: rally_ext_* and interior_* loops (cut). Removed: rally_off_* (the baked overrun() loops).
Other engine takes for later cuts: rallycross_idle_1650, onboard_3100, turbo_dyno_4900 / 5350 (these
two are ~2450 / 2700 rpm by the same rule), rev sweeps, pass-bys, onboard contact mic.
Drivetrain recordings (2026-12): the turbo whistle (held at full boost) and the spool-down whistle are cut
from the owner's copy of freesound 496171 (assets-src/audio/owner/, CC0 confirmed on the freesound page),
high-passed to strip the engine (tools/build_audio.py modes tone / hpclip); the straight-cut gear whine
is a reverse-gear take (freesound 275805, CC BY 3.0: credit below). Both loops are pitched at runtime and
blended over the quieter synth. Still synthesised in src/fx/audio.js (no legal recording reachable): the
blow-off hiss (best candidate: Wikimedia Commons "Peugeot 406 Turbo (turbocharged, HKS blow-off valve) -
engine and exhaust sound (YouTube kx0Tvu4 K04).opus", nick7100, CC BY 3.0, 77 s; the file host answered
429 to every download from here: fetch it and cut the blow-offs to replace the synth), intake rush, idle
gear rattle (now random-strength ticks on the idle grains' firing pulses in engine-grains.js; no CC0 / CC BY gear-rattle take found on freesound, Commons, OpenGameArt or the GameCrew
library) and the shift thump under the recorded gear select. Anti-lag: recorded (797835 below). Not used:
SFXMint (AI-generated, not recordings).

Owner recordings, second pass (2026-12-05; assets-src/audio/owner/, full-quality WAVs). Licences: 814880, 273334
and 496171 CC0 (freesound pages, recorded in assets-src/audio/freesound.jsonl); 336787 CC BY 4.0 (read from its
freesound page on Dec 5: credit below). What each is used for (tools/build_audio.py; analysed by spectrogram,
onset detection and rpm tracks of the firing line before cutting):
- 814880 (monte32, "Rally Car Takeoff", a hill-climb with several cars): every engine pool now cut from the WAV
  instead of the lossy preview (sample-aligned: cross-correlation 0.997+ at 0 ms). grains_on gains a launch
  (35.0-35.9 s, 1700 -> 5100 rpm) and two pulls (12.55-14.15, 70.85-71.4 s), so on-load now covers
  1700-7150 rpm; grains_off gains three lifts (3.9-5.6, 71.4-72.45, 61.0-62.4 s). Fast sweeps are tracked by
  harmonic summation (build_audio.py hs_track) where the single-line tracker loses the line; every new
  segment checked: cycle length x rpm label = 30 +-1 (two candidate windows failed that check and were
  dropped). Its real exhaust bangs (4.95, 7.69, 19.23, 66.29, 67.18, 95.78, 104.05, 104.63, 105.80 s) form
  the pops bank, and its launch-control crackle (45.55-47.1 s, 17 bursts split at their onsets) the crackle
  bank: lift-off pops, upshift ignition-cut pops, overrun crackle and the pops under the anti-lag bangs, a
  random take each time, never the same twice in a row.
- 273334 (ulose2piranha, WRX boxer with a 3" turbo-back exhaust): grains_exh, the exterior exhaust layer
  (its idle burble at ~750 rpm and free revs to ~3300 rpm; outside the car only, faded out above ~4500 rpm
  where it would be pitched too far), and its two free-rev decays (10.2-12.3, 26.0-27.5 s: boxer burble
  3000 -> 1000 rpm) in grains_off for low-rpm overrun. It has no usable pops (the transients after the
  engine stops are handling noise at -40 dB), so pops come from 814880.
- 336787 (luminadii): there are no beeps in it: the "count down" is a person calling it over the idling car
  (formant-shaped harmonic arcs, 0.3-3.85 s), which would clash with the co-driver's count, so it is not used.
  Used: the gravel thrown up by the launch (3.85-6.0 s, a one-shot on a loose-surface launch) and its spray
  high-passed above the engine (4.15-5.65 s, the wheelspin spray loop on gravel / sand). The drive-away
  (6-18 s) is too distant and thin for a pass-by; the outside pass-by is the engine itself with distance,
  air absorption, pan and doppler from the camera (src/fx/audio.js place()).
- 496171: unchanged (turbo whistle, spool-down, dyno lift in grains_off).
- The start clock beeps are the real beeper of 385928 (CC0): beep_count (0-0.56 s) and beep_go (2.985-3.95 s).
- Stones: the two stone takes (179365, 179341) are cut at every hit onset into banks, so a stone never lands
  on silence (the old random slices often did).
Synth left (nothing real covers it): the dump-valve flutter (659544's blow-off is only 5-10 dB over its noise floor), intake rush, the dog-ring thump under the gear
select, idle rattle ticks; the synth engine, turbo tone, gear whine and surface noise now play only while the
recordings load or if they fail.

| runtime file | freesound source | author | licence | mode | size |
|---|---|---|---|---|---|
| audio/engine/rallycross_idle_1650.ogg | [179668](https://freesound.org/people/ikbenraar/sounds/179668/) Rally_Cross_Idle and start.aif | ikbenraar | CC0 | cut | 32 KB |
| audio/engine/rally_ext_1330.ogg | [814880](https://freesound.org/people/monte32/sounds/814880/) Rally Car Takeoff | monte32 | CC0 | cut | 13 KB |
| audio/engine/rally_ext_2500.ogg | [814880](https://freesound.org/people/monte32/sounds/814880/) Rally Car Takeoff | monte32 | CC0 | cut | 49 KB |
| audio/engine/rally_ext_4000.ogg | [814880](https://freesound.org/people/monte32/sounds/814880/) Rally Car Takeoff | monte32 | CC0 | cut | 11 KB |
| audio/engine/rally_ext_5600.ogg | [814880](https://freesound.org/people/monte32/sounds/814880/) Rally Car Takeoff | monte32 | CC0 | cut | 16 KB |
| audio/engine/rally_ext_6150.ogg | [814880](https://freesound.org/people/monte32/sounds/814880/) Rally Car Takeoff | monte32 | CC0 | cut | 14 KB |
| audio/engine/grains_on.ogg (+ .json) | [814880](https://freesound.org/people/monte32/sounds/814880/) Rally Car Takeoff (owner upload, full WAV): 86.9-88.55, 42.2-46.7, 60.7-62.25, 96.95-100.9, 91.0-93.4, 94.0-95.5, 20.0-22.2, 35.0-35.9, 12.55-14.15, 70.85-71.4 s | monte32 | CC0 | grains: 10 windows, 2786 cycles, 1700-7150 rpm | 252 KB |
| audio/engine/grains_off.ogg (+ .json) | [496171](https://freesound.org/people/editboy23/sounds/496171/) Import car revs on Chassis Dyno with Turbo.wav (owner upload, full WAV) 25.6-26.2 s; [814880](https://freesound.org/people/monte32/sounds/814880/) (owner WAV) 3.9-5.6, 71.4-72.45, 61.0-62.4 s; [273334](https://freesound.org/people/ulose2piranha/sounds/273334/) WRX - Exhaust sounds (owner WAV) 10.2-12.3, 26.0-27.5 s | editboy23; monte32; ulose2piranha | CC0 | grains (overrun), 1000-5830 rpm | 85 KB |
| audio/engine/grains_exh.ogg (+ .json) | [273334](https://freesound.org/people/ulose2piranha/sounds/273334/) WRX - Exhaust sounds (owner upload, full WAV) 0.3-6.8, 7.0-7.8, 9.4-10.2, 14.9-17.0 s | ulose2piranha | CC0 | grains (exterior exhaust), 700-3260 rpm | 98 KB |
| audio/engine/grains_idle.ogg (+ .json) | [179668](https://freesound.org/people/ikbenraar/sounds/179668/) Rally_Cross_Idle and start.aif; [814880](https://freesound.org/people/monte32/sounds/814880/) 0.05-1.08 s | ikbenraar; monte32 | CC0 | grains (idle) | 153 KB |
| audio/engine/grains_cabin.ogg (+ .json) | [152661](https://freesound.org/people/alexftw123/sounds/152661/) Car Acceleration Inside Car.wav | alexftw123 | CC0 | grains (interior) | 174 KB |
| audio/engine/onboard_3100.ogg | [481726](https://freesound.org/people/craigsmith/sounds/481726/) R20-37-Constant Fast Car Engine.wav | craigsmith | CC0 | cut | 115 KB |
| audio/engine/interior_3100.ogg | [152661](https://freesound.org/people/alexftw123/sounds/152661/) Car Acceleration Inside Car.wav | alexftw123 | CC0 | cut | 11 KB |
| audio/engine/interior_4000.ogg | [152661](https://freesound.org/people/alexftw123/sounds/152661/) Car Acceleration Inside Car.wav | alexftw123 | CC0 | cut | 11 KB |
| audio/engine/turbo_dyno_4900.ogg | [496171](https://freesound.org/people/editboy23/sounds/496171/) Import car revs on Chassis Dyno with Turbo.wav | editboy23 | CC0 | cut | 20 KB |
| audio/engine/turbo_dyno_5350.ogg | [496171](https://freesound.org/people/editboy23/sounds/496171/) Import car revs on Chassis Dyno with Turbo.wav | editboy23 | CC0 | cut | 23 KB |
| audio/engine/wrx_idle_revs.ogg | [273334](https://freesound.org/people/ulose2piranha/sounds/273334/) WRX - Exhaust sounds | ulose2piranha | CC0 | shot | 306 KB |
| audio/engine/dyno_rev_sweep.ogg | [496171](https://freesound.org/people/editboy23/sounds/496171/) Import car revs on Chassis Dyno with Turbo.wav | editboy23 | CC0 | shot | 363 KB |
| audio/engine/rallycross_start.ogg | [179667](https://freesound.org/people/ikbenraar/sounds/179667/) Rally_Cross_Start.aif | ikbenraar | CC0 | shot | 342 KB |
| audio/engine/rally_passby.ogg | [377133](https://freesound.org/people/jaromarsalek/sounds/377133/) rally_car_passthru.wav | jaromarsalek | CC0 | shot | 176 KB |
| audio/engine/racing_passby.ogg | [319397](https://freesound.org/people/Tito%20Lahaye/sounds/319397/) racingcar3.wav | Tito Lahaye | CC0 | shot | 207 KB |
| audio/engine/ascona_passby_distant.ogg | [536281](https://freesound.org/people/eklensounds/sounds/536281/) Rally_Bohemia_V2_Sportcar_Passby_Opel_Ascona_A_Dis | eklensounds | CC0 | shot | 364 KB |
| audio/engine/onboard_contact_mini.ogg | [669622](https://freesound.org/people/TheLittleCrow/sounds/669622/) Car Engine Contact Recording-Mini Cooper S 2019_Gu | TheLittleCrow | CC0 | shot | 293 KB |
| audio/engine/underhood_accel.ogg | [141240](https://freesound.org/people/lovretta/sounds/141240/) Renault 19 underhood acceleration | lovretta | CC0 | shot | 380 KB |
| audio/turbo/spool_blowoff.ogg | [659544](https://freesound.org/people/EwanPenman11/sounds/659544/) Turbo Spooling and Blow Off.WAV | EwanPenman11 | CC0 | shot | 63 KB |
| audio/turbo/whistle_496171.ogg | [496171](https://freesound.org/people/editboy23/sounds/496171/) Import car revs on Chassis Dyno with Turbo.wav (owner upload, full WAV) | editboy23 | CC0 | tone 24.0-25.45 s, high-pass 3.5 kHz | 15 KB |
| audio/turbo/spooldown_496171.ogg | [496171](https://freesound.org/people/editboy23/sounds/496171/) Import car revs on Chassis Dyno with Turbo.wav (owner upload, full WAV) | editboy23 | CC0 | hpclip 30.4-33.6 s, high-pass 4.5 kHz | 36 KB |
| audio/gearbox/whine_275805.ogg | [275805](https://freesound.org/people/jessepash/sounds/275805/) Car_ReverseWhine_1.wav | jessepash | **CC BY 3.0**: credit "Car_ReverseWhine_1 by jessepash (freesound.org), CC BY 3.0" | tone 5.6-7.1 s, high-pass 220 Hz | 14 KB |
| audio/antilag/antilag_bangs.ogg | [797835](https://freesound.org/people/modusmogulus/sounds/797835/) Car Antilag (No cleanup, 32float) | modusmogulus | CC0 | shot | 106 KB |
| audio/antilag/backfire_1.ogg | [105351](https://freesound.org/people/CeebFrack/sounds/105351/) BACKFIRE.ogg | CeebFrack | CC0 | shot | 20 KB |
| audio/antilag/backfire_2.ogg | [385935](https://freesound.org/people/P%C3%B3l/sounds/385935/) S012_Engine_Backfire_Mono.wav | Pól | CC0 | shot | 8 KB |
| audio/antilag/backfire_reverb.ogg | [675723](https://freesound.org/people/craigsmith/sounds/675723/) S41-25 Car backfires; reverberant.wav | craigsmith | CC0 | shot | 69 KB |
| audio/antilag/pops_814880.ogg (+ .json) | [814880](https://freesound.org/people/monte32/sounds/814880/) (owner WAV) 9 single bangs, see above | monte32 | CC0 | bank | 29 KB |
| audio/antilag/crackle_814880.ogg (+ .json) | [814880](https://freesound.org/people/monte32/sounds/814880/) (owner WAV) 45.55-47.1 s, 17 crackle bursts | monte32 | CC0 | bank | 27 KB |
| audio/gearbox/shift_lotus_up.ogg | [697836](https://freesound.org/people/conicity/sounds/697836/) Shifting Lotus Elise 1-6 Interior | conicity | CC0 | shot | 118 KB |
| audio/gearbox/shift_lotus_down.ogg | [697837](https://freesound.org/people/conicity/sounds/697837/) Shifting Lotus Elise 6-1 Interior | conicity | CC0 | shot | 118 KB |
| audio/gearbox/gear_select.ogg | [629324](https://freesound.org/people/greatsoundstube/sounds/629324/) gear select.wav | greatsoundstube | CC0 | shot | 20 KB |
| audio/gearbox/column_select.ogg | [118243](https://freesound.org/people/E-Audio/sounds/118243/) Column Gear Select Up (mono).wav | E-Audio | CC0 | shot | 12 KB |
| audio/gearbox/shift_elantra.ogg | [116598](https://freesound.org/people/mrmccormack/sounds/116598/) MrM_ElantraGearShfit.wav | mrmccormack | CC0 | shot | 68 KB |
| audio/surface/gravel_tyres_1.ogg | [251661](https://freesound.org/people/OBXJohn/sounds/251661/) Tires on Gravel Road 1 | OBXJohn | CC0 | loop | 100 KB |
| audio/surface/gravel_tyres_2.ogg | [251662](https://freesound.org/people/OBXJohn/sounds/251662/) Tires on Gravel Road 2 | OBXJohn | CC0 | loop | 164 KB |
| audio/surface/gravel_road.ogg | [341069](https://freesound.org/people/seth-m/sounds/341069/) gravel road | seth-m | CC0 | loop | 66 KB |
| audio/surface/gravel_long.ogg | [521272](https://freesound.org/people/leo153/sounds/521272/) driving on gravel road.wav | leo153 | CC0 | loop | 296 KB |
| audio/surface/gravel_wheelspin.ogg | [152657](https://freesound.org/people/alexftw123/sounds/152657/) Wheel Spin on Gravel.wav | alexftw123 | CC0 | shot | 43 KB |
| audio/surface/forest_road_gravel.ogg | [411206](https://freesound.org/people/straget/sounds/411206/) Going on a forest road gravel and grass.wav | straget | CC0 | loop | 230 KB |
| audio/surface/gravel_interior.ogg | [784177](https://freesound.org/people/loganzsound/sounds/784177/) Honda CRV 2014 Interior Gravel Road 03 | loganzsound | CC0 | loop | 283 KB |
| audio/surface/stones_hits.ogg | [179365](https://freesound.org/people/lolamadeus/sounds/179365/) Small Rock and Stone Hits.wav | lolamadeus | CC0 | shot | 160 KB |
| audio/surface/gravel_impacts.ogg | [179341](https://freesound.org/people/lolamadeus/sounds/179341/) Gravel Impacts and Falls.wav | lolamadeus | CC0 | shot | 160 KB |
| audio/surface/stones_179365.ogg (+ .json) | [179365](https://freesound.org/people/lolamadeus/sounds/179365/) Small Rock and Stone Hits.wav | lolamadeus | CC0 | bank: 54 hits | 104 KB |
| audio/surface/gravel_179341.ogg (+ .json) | [179341](https://freesound.org/people/lolamadeus/sounds/179341/) Gravel Impacts and Falls.wav | lolamadeus | CC0 | bank: 69 hits | 135 KB |
| audio/surface/gravel_launch_336787.ogg | [336787](https://freesound.org/people/luminadii/sounds/336787/) Count down and drive away car rally gravel.wav (owner upload, float WAV) 3.85-6.0 s | luminadii | CC BY 4.0 | clip | 25 KB |
| audio/surface/gravel_spray_336787.ogg | [336787](https://freesound.org/people/luminadii/sounds/336787/) (owner WAV) 4.15-5.65 s, high-passed 900 Hz | luminadii | CC BY 4.0 | tone (loop) | 16 KB |
| audio/surface/tarmac_interior_1.ogg | [383476](https://freesound.org/people/Daphne_in_Wonderland/sounds/383476/) Car interior driving 02.wav | Daphne_in_Wonderland | CC0 | loop | 282 KB |
| audio/surface/tarmac_interior_2.ogg | [50910](https://freesound.org/people/RutgerMuller/sounds/50910/) In Car Driving.aif | RutgerMuller | CC0 | loop | 273 KB |
| audio/surface/tarmac_interior_3.ogg | [179121](https://freesound.org/people/jc144940/sounds/179121/) Car Interior Driving Down Road.aiff | jc144940 | CC0 | loop | 290 KB |
| audio/surface/tyre_squeak.ogg | [104026](https://freesound.org/people/RutgerMuller/sounds/104026/) Tires Squeaking.aif | RutgerMuller | CC0 | shot | 20 KB |
| audio/surface/handbrake_turn_1.ogg | [76804](https://freesound.org/people/audible-edge/sounds/76804/) AE0090 Volvo 740 GLE handbrake turn 01.flac | audible-edge | CC0 | shot | 99 KB |
| audio/surface/handbrake_turn_2.ogg | [76805](https://freesound.org/people/audible-edge/sounds/76805/) AE0091 Volvo 740 GLE handbrake turn 02.flac | audible-edge | CC0 | shot | 72 KB |
| audio/surface/handbrake_turn_3.ogg | [71741](https://freesound.org/people/audible-edge/sounds/71741/) Nissan Maxima handbrake turn (04-25-2009).wav | audible-edge | CC0 | shot | 97 KB |
| audio/surface/tyre_squeal.ogg | [71739](https://freesound.org/people/audible-edge/sounds/71739/) Chrysler LHS tire squeal 04 (04-25-2009).wav | audible-edge | CC0 | shot | 161 KB |
| audio/surface/mud_stuck_wheelspin.ogg | [675266](https://freesound.org/people/craigsmith/sounds/675266/) S07-20 car stuck in mud; medium distance engine re | craigsmith | CC0 | shot | 393 KB |
| audio/surface/mud_pool_loop.ogg | [783118](https://freesound.org/people/qubodup/sounds/783118/) Mudpool Loop with Background Sounds | qubodup | CC0 | loop | 130 KB |
| audio/surface/puddle_splash.ogg | [563021](https://freesound.org/people/cookies+policy/sounds/563021/) Water Puddle Splash | cookies+policy | CC0 | shot | 48 KB |
| audio/surface/puddle_car.ogg | [18412](https://freesound.org/people/Tristan/sounds/18412/) tg_on puddle+car.wav | Tristan | CC0 | shot | 372 KB |
| audio/surface/offroad_4x4_dirt_puddles.ogg | [668552](https://freesound.org/people/felix.blume/sounds/668552/) Car driving in exterior, Toyota Landcruiser 4x4, m | felix.blume | CC0 | loop | 374 KB |
| audio/surface/snow_ice_tyres.ogg | [71099](https://freesound.org/people/dunebuggy/sounds/71099/) tires_snow_ice_slow.wav | dunebuggy | CC0 | loop | 85 KB |
| audio/surface/wet_snow_cars.ogg | [66048](https://freesound.org/people/Bidone/sounds/66048/) cars drive slow wet snow.mp3 | Bidone | CC0 | loop | 354 KB |
| audio/surface/snow_crunch_steps.ogg | [559459](https://freesound.org/people/mshahen/sounds/559459/) Footsteps or Walking in Hard Crunchy Snow | mshahen | CC0 | loop | 162 KB |
| audio/impact/car_crash.ogg | [237375](https://freesound.org/people/squareal/sounds/237375/) Car Crash | squareal | CC0 | shot | 44 KB |
| audio/impact/car_crash_glass.ogg | [592388](https://freesound.org/people/magnuswaker/sounds/592388/) Car Crash (with Glass) | magnuswaker | CC0 | shot | 27 KB |
| audio/impact/metal_hit.ogg | [321482](https://freesound.org/people/dslrguide/sounds/321482/) Metal Hit 2  | dslrguide | CC0 | shot | 15 KB |
| audio/impact/hood_impact.ogg | [329516](https://freesound.org/people/LPA134/sounds/329516/) Hood Impact | LPA134 | CC0 | shot | 21 KB |
| audio/impact/fast_collision.ogg | [332056](https://freesound.org/people/qubodup/sounds/332056/) Fast Collision | qubodup | CC0 | shot | 6 KB |
| audio/impact/collision.ogg | [332058](https://freesound.org/people/qubodup/sounds/332058/) Collision | qubodup | CC0 | shot | 13 KB |
| audio/impact/clank_collision.ogg | [151624](https://freesound.org/people/qubodup/sounds/151624/) Clank Car Crash Collision | qubodup | CC0 | shot | 9 KB |
| audio/impact/tree_trunk_hits.ogg | [550918](https://freesound.org/people/Profispiesser/sounds/550918/) FXSaSc Wood Tree Trunk Impact Ground Forest 5 Vari | Profispiesser | CC0 | shot | 136 KB |
| audio/impact/rock_smash.ogg | [512243](https://freesound.org/people/NeoSpica/sounds/512243/) Rock Smash | NeoSpica | CC0 | shot | 81 KB |
| audio/impact/tree_falling.ogg | [139952](https://freesound.org/people/ecfike/sounds/139952/) A Tree Falling Down.wav | ecfike | CC0 | shot | 49 KB |
| audio/glass/glass_break.ogg | [221528](https://freesound.org/people/unfa/sounds/221528/) Glass Break | unfa | CC0 | shot | 11 KB |
| audio/glass/glass_smash.ogg | [244238](https://freesound.org/people/chewiesmissus/sounds/244238/) Glass Smash.wav | chewiesmissus | CC0 | shot | 21 KB |
| audio/glass/breaking_glass_long.ogg | [204777](https://freesound.org/people/ngruber/sounds/204777/) Breaking Glass  | ngruber | CC0 | shot | 182 KB |
| audio/ambience/rain_on_car_hood.ogg | [79872](https://freesound.org/people/RoofDog/sounds/79872/) Rain on Car Hood.wav | RoofDog | CC0 | loop | 492 KB |
| audio/ambience/rain_inside_car.ogg | [219245](https://freesound.org/people/pulswelle/sounds/219245/) Inside Car - Raining Outside | pulswelle | CC0 | loop | 827 KB |
| audio/ambience/rain_light_rural.ogg | [200273](https://freesound.org/people/jmbphilmes/sounds/200273/) Rain light 2 (rural) | jmbphilmes | CC0 | loop | 503 KB |
| audio/ambience/rain_heavy.ogg | [507902](https://freesound.org/people/inuetc/sounds/507902/) Heavy Rain Sound - Inu Etc.mp3 | inuetc | CC0 | loop | 473 KB |
| audio/ambience/wind_strong.ogg | [459981](https://freesound.org/people/florianreichelt/sounds/459981/) Strong Wind | florianreichelt | CC0 | loop | 405 KB |
| audio/ambience/wind_inside_car.ogg | [82267](https://freesound.org/people/ra_gun/sounds/82267/) Wind-inside car-091007.wav | ra_gun | CC0 | loop | 741 KB |
| audio/ambience/wind_in_trees.ogg | [150174](https://freesound.org/people/deleted_user_229898/sounds/150174/) wind in the trees | deleted_user_229898 | CC0 | loop | 733 KB |
| audio/ambience/wind_strong_2.ogg | [97397](https://freesound.org/people/jpnien/sounds/97397/) Wind strong JPN.wav | jpnien | CC0 | loop | 269 KB |
| audio/ambience/forest_spring_afternoon.ogg | [385280](https://freesound.org/people/bajko/sounds/385280/) sfx_amb_forest_spring_afternoon-01.wav | bajko | CC0 | loop | 1108 KB |
| audio/ambience/wind_trees_birds.ogg | [538197](https://freesound.org/people/HighPeakEmma/sounds/538197/) Wind in the Trees with Birds.m4a | HighPeakEmma | CC0 | loop | 356 KB |
| audio/ambience/forest_day.ogg | [517042](https://freesound.org/people/sonidosreales245/sounds/517042/) ForestDay_BW.66.wav | sonidosreales245 | CC0 | loop | 1052 KB |
| audio/ambience/mountain_wind_birds.ogg | [288899](https://freesound.org/people/petebuchwald/sounds/288899/) Rocky Mountain Outdoors:  wind and birds | petebuchwald | CC0 | loop | 1189 KB |
| audio/start/short_beep_countdown.ogg | [368779](https://freesound.org/people/gurie/sounds/368779/) Short beep countdown | gurie | CC0 | shot | 18 KB |
| audio/start/countdown_signal.ogg | [385928](https://freesound.org/people/P%C3%B3l/sounds/385928/) S001_Countdown_Signal.wav | Pól | CC0 | shot | 28 KB |
| audio/start/race_countdown.ogg | [434795](https://freesound.org/people/aditwayer/sounds/434795/) Race Countdown.wav | aditwayer | CC0 | shot | 61 KB |
| audio/start/beep_count.ogg | [385928](https://freesound.org/people/P%C3%B3l/sounds/385928/) S001_Countdown_Signal.wav 0-0.56 s | Pól | CC0 | clip | 8 KB |
| audio/start/beep_go.ogg | [385928](https://freesound.org/people/P%C3%B3l/sounds/385928/) S001_Countdown_Signal.wav 2.985-3.95 s | Pól | CC0 | clip | 11 KB |
| audio/misc/flag_waving.ogg | [221090](https://freesound.org/people/AlaskaRobotics/sounds/221090/) waving flag | AlaskaRobotics | CC0 | loop | 131 KB |
| audio/misc/helicopter_bell407.ogg | [348991](https://freesound.org/people/bzamecnik/sounds/348991/) Powerful helicopter sound Bell 407 OK-ALB | bzamecnik | CC0 | loop | 554 KB |


### Co-driver calls -> assets/audio/codriver/<call>.ogg + index.json (CC-BY 4.0)
"Rally Co-Driver Pacenote Cues" by SentientMattress, https://freesound.org/people/SentientMattress/sounds/833028/
(radio-filtered real voice). Transcribed with faster-whisper (small.en), cut at the quietest point between
calls (tools/split_codriver.py): 95 clips: countdown 5..1 + go; one..five left/right with "into" and "and"
variants; opens, tightens, crest, over crest, jump, into/over jump, care, caution, double / triple caution,
don't cut; distances 40..200 (every 10); onto mud / dirt / snow / asphalt / tarmac; hairpin left/right,
square left/right (+ into / and); to finish. Missing: six, "long", "keep in/out", "brake": TTS or a new
recording would fill them.

## Credits (CC-BY: must appear in the credits screen)
- "Car_ReverseWhine_1" by jessepash (https://freesound.org/people/jessepash/sounds/275805/), CC BY 3.0. The straight-cut gear whine. Changes: 1.5 s window cut, high-passed at 220 Hz, looped, loudness-normalised (assets/audio/gearbox/whine_275805.ogg); pitched by road speed at runtime.
- "Count down and drive away car rally gravel.wav" by luminadii (https://freesound.org/people/luminadii/sounds/336787/), CC BY 4.0. The gravel thrown up at a launch and the wheelspin spray on gravel. Changes: 3.85-6.0 s cut and faded; 4.15-5.65 s high-passed at 900 Hz and looped; loudness-normalised (assets/audio/surface/gravel_launch_336787.ogg, gravel_spray_336787.ogg).
- "Rally Co-Driver Pacenote Cues" by SentientMattress (https://freesound.org/people/SentientMattress/sounds/833028/), CC BY 4.0. Changes: cut into single calls, faded.
- "Mannequin Man" by vinish.dev (https://vinish.dev/free-3d-models/), CC BY 4.0. Changes: mesh simplified, textures dropped (used as an animation clip source).
- "Skoda Fabia R5 Rally Car" by SenturyUK (https://sketchfab.com/3d-models/skoda-fabia-r5-rally-car-fe062f0fd05e43a6a32a88a1aa39ef14), CC BY 4.0 (from the GLB's asset metadata). The default player car, exterior and its own cockpit, and other players' cars. Changes: baked to metres in the car frame, wheels split per corner, simplified (LOD0 / LOD1), livery map re-linked to the body, textures to WebP, quantized (assets/cars/fabia*.glb, tools/build_cars.mjs). The livery map is repainted: all maker's and sponsors' lettering is removed and the borders of its colour fields redrawn (tools/build_livery.py); the names on the car are invented (src/car/decals.js). The bonnet / tail badges and the wheel hub's lettering are still the model's own: replace them before any commercial release.
- "Rally Car" by SpatialNeglect (https://sketchfab.com/3d-models/rally-car-e0dfd3b6d19947df85002fd8de0a3a02), CC BY-NC 4.0 (NON-COMMERCIAL, development only): the selectable second car (menu "Car", ?car=rallycar), complete with cockpit and driver. Not used in the default car (the Fabia's own cockpit fitted better). Changes as for the Fabia (assets/cars/rallycar*.glb). Remove before any commercial release.
- "car racer driver, T pose" by Chenzoss (https://sketchfab.com/3d-models/car-racer-driver-t-pose-938a6ebaa28e46f380240b43a8c2a008), CC BY 4.0. Changes: rescaled, auto-rigged to a Mixamo skeleton, seated poses added, simplified, textures re-encoded (assets/characters/driver_rigged*.glb).
- "generic-hand" left / right hand models from WebXR Input Profiles (@webxr-input-profiles/assets 1.0.20, https://github.com/immersive-web/webxr-input-profiles), Copyright (c) 2019 Amazon, MIT License (assets/characters/hands/LICENSE-webxr-input-profiles.md). The driver's five-finger glove hands. Changes: none to the files (assets/characters/hands/left.glb, right.glb); the racing-glove colours are vertex colours set at load (src/people/hands.js).
- "Hay bales" by Zbrojmistrz (https://sketchfab.com/3d-models/hay-bales-d6e087f9a2a9416c94918f0503943c17), CC BY 4.0. Changes: one bale of the pair kept, LOD, textures re-encoded (assets/props/hay_bale_*.glb).
- "Traffic Cones" by NotAnotherApocalypticCo. (https://sketchfab.com/3d-models/traffic-cones-e03b1d2dfdc0416bb8324d15573ea60c), CC BY 4.0. Changes: set split into single pieces, LOD, textures re-encoded (assets/props/traffic_*.glb).
- "Tent canopy rectangular" by MozillaHubs (https://sketchfab.com/3d-models/tent-canopy-rectangular-256b7c9e92d54a49af295be120b5ec59), CC BY 4.0. Changes: rescaled, double-sided, textures re-encoded (assets/props/tent_canopy_*.glb).
- "Realistic fir trees pack (LODS, gameready)" by LOLIPOP (https://sketchfab.com/lolipop_1707), https://sketchfab.com/3d-models/realistic-fir-trees-pack-lods-gameready-f58e8b6d733e4b0586e5b7db847b89e7, CC BY 4.0. Changes: split per tree and LOD, re-origined at the trunk base, branches alpha-tested instead of blended, crown attributes added, quantized, textures re-encoded to WebP, octahedral impostors rendered from the model (assets/veg/lolipop/fir*); the game takes only the measurements of the trees (manifest.json: height, crown outline, trunk) and grows its own spruces to them (src/render/fir.js); their needle sprays are drawn by tools/build_spray_cards.mjs (fir_sprays_c / _n, no photo or scan in them), the bark is Poly Haven's fir_bark. The model files fir*_lod*.glb and fir*_bb_* are no longer loaded.
- "Five Birch trees pack (lowpoly, LODs)" by LOLIPOP (https://sketchfab.com/lolipop_1707), https://sketchfab.com/3d-models/five-birch-trees-pack-lowpoly-lods-08fe5117138e4fdaa7ca440ef1201e07, CC BY 4.0. Changes: as for the fir pack; LOD2 bark simplified (assets/veg/lolipop/birch*); the leaves drawn anew at their true size on the pack's card layout (tools/build_spray_cards.mjs, birch_sprays_c / _n; the pack's picture of the trunk foot kept); a leafless winter version of the leaf atlas (tools/build_birch_winter.mjs: our own drawn twigs on the pack's card layout, its picture of the trunk foot kept); the trunk feet rebuilt from the stem and the sprays turned at load.

## Cars (step 5) -> assets/cars/<id>.glb (LOD0, player) / <id>_lod1.glb (other players) / <id>.json (measured)
Built by tools/build_cars.mjs from the owner's uploads in assets-src/cars (git-ignored). The JSON holds
the measured wheel centres, wheelbase, track, tyre radius, steering hub + column tilt and body bounds;
src/car/vehicle.js CAR uses them (wheelbase 2.477, track 1.575, tyre radius 0.321: the real Fabia R5
has a 2.478 m wheelbase).

| id | source | author | licence | source tris / MB | LOD0 tris / KB | LOD1 tris / KB |
|---|---|---|---|---|---|---|
| fabia | https://sketchfab.com/3d-models/skoda-fabia-r5-rally-car-fe062f0fd05e43a6a32a88a1aa39ef14 | SenturyUK | CC-BY-4.0 | 520k / 30.2 | 118k / 5181 | 23k / 1049 |
| rallycar | https://sketchfab.com/3d-models/rally-car-e0dfd3b6d19947df85002fd8de0a3a02 | SpatialNeglect | CC-BY-NC-4.0 (dev only) | 206k / 30.6 | 84k / 5903 | 18k / 1475 |

Found while building: the Fabia has a complete cockpit of its own (dash, steering wheel, shift lights,
gear display, bucket seats with harnesses, roll cage, carbon door cards, hydraulic handbrake), aligned
with its own windscreen and pillars, so it is the cockpit of the default car; the Rally Car (a
different body: Impreza-style saloon) is offered whole as the second car instead of transplanting its
interior. The Fabia's body mesh had lost its livery map in the Sketchfab export; the livery atlas
(mat_18) maps onto its UVs exactly.

## Needs owner download (login required; all free; check each licence on the page)
- Driver for the cockpit, realistic race suit + helmet, CC-BY 4.0, 19.7k tris, T-pose:
  "car racer driver, T pose" by Chenzoss https://sketchfab.com/3d-models/car-racer-driver-t-pose-938a6ebaa28e46f380240b43a8c2a008
  Lower-poly alternative: "Race Car Driver" by tomkart (CC-BY, 5.1k) https://sketchfab.com/3d-models/race-car-driver-a8503189a20a441893b66e4c57d3231b
  Then rig it on https://www.mixamo.com (auto-rigger) and take Mixamo "Driving" / "Sitting" clips (Adobe login; Mixamo terms allow use in games).
- Hay bales: "Hay bales" by Zbrojmistrz (CC-BY, 3.1k, realistic) https://sketchfab.com/3d-models/hay-bales-d6e087f9a2a9416c94918f0503943c17 ;
  photoscan "Hay bales" by Abby Crawford (CC-BY, 333k, needs decimation) https://sketchfab.com/3d-models/hay-bales-9a9f28d0e59a43e49d860912c47b8767 ;
  "Hay bale" by NoodlePoodle (CC-BY, 9.5k, + snowy version) https://sketchfab.com/3d-models/hay-bale-e01a6a0f9ed843279adfac2427c99679
- Traffic cones / barricades / lights: "Traffic Cones" by NotAnotherApocalypticCo. (CC-BY, 13 meshes, 4K PBR) https://sketchfab.com/3d-models/traffic-cones-e03b1d2dfdc0416bb8324d15573ea60c
- Tent canopy for service / spectator areas: "Tent Canopy - rectangular" by MozillaHubs (CC-BY, 2k) https://sketchfab.com/3d-models/tent-canopy-rectangular-256b7c9e92d54a49af295be120b5ec59
- Original WAV/FLAC of any sound above (higher quality than the previews): the freesound page of each id, free login.
- Not found anywhere free: a start / finish arch or gantry, timing boards and rally-style spectator cars that
  look real; recommended to build them in code (simple geometry) with the sign faces and prop textures above.

## Vegetation in the game (step 3, Dec 4): assets/veg/
Built by `node --max-old-space-size=10000 tools/build_trees.mjs prep`, the bake page `tools/bake/vegbake.html` (driver: one headless Chromium, renders the real needle geometry), `tools/build_trees.mjs pack`, then `node --max-old-space-size=1400 tools/build_sprays.mjs` (the conifers' final cards, wood and atlas `cards_c` / `cards_n`, from the needle geometry `prep` leaves in assets-src/veg/bake; ~1 min, no browser), `node tools/build_birch_winter.mjs`, `node tools/build_spray_cards.mjs` (both conifer atlases carry the height of lying snow in the alpha of `_n`: tools/snow_height.mjs), `node tools/build_veg.mjs`, `python3 tools/build_blades.py`. Preview: `tools/preview.html?scene=forest|row|grass|props`.
No generated trees: every tree is the real Poly Haven geometry; its needles are rendered from the real twig meshes into card atlases.
Impostors of every tree kind: `node tools/bake_impostors.mjs` (no browser, ~5 min, ~250 MB) rasterises the shipped LOD0 models (the CC0 Poly Haven and the CC BY 4.0 LOLIPOP trees below, same credits) into `assets/veg/tex/imp/` (15 kinds, `<kind>_c.webp` 768 colour + coverage, `<kind>_n.webp` 384 normal + depth, the snow stages' set in `winter/`, `detail.webp` painted needles / twigs / leaves, `imp.json` sizes), one set for Quest and PC. The colours come from src/render/treelook.js: bake again after changing it. Tree LOD sheet: `tools/treesheet.html`.

| kind(s) | runtime asset | source | author | licence | tris LOD0 / LOD1 | notes |
|---|---|---|---|---|---|---|
| snag | trees.bin snag | https://polyhaven.com/a/fir_tree_01 | Rico Cilliers, Rob Tuytel | CC0 | 3.3k / 0.9k | fir c of the set without needles: trunk tube (fir_bark), dead boughs of the scan as tubes |
| pine0-2 | trees.bin pine0/1/2 | https://polyhaven.com/a/pine_tree_01 | Rico Cilliers, Rob Tuytel | CC0 | 9.9k (Quest 3.7k) / 1.6k (pine0) | trunk tube (pine_bark), boughs of the scan as tubes, one card per twig of the scan; atlas cards_c / cards_n 2048 (Quest 1024): 7 twigs x 2 views, 5 twig groups, 6 spruce sprays, rendered from the needle triangles |
| sapFir, sapPine | trees.bin | https://polyhaven.com/a/fir_sapling , https://polyhaven.com/a/pine_sapling_small | Rob Tuytel, Rico Cilliers | CC0 | 0.7k / 0.4k | the saplings' own stems; sprays of the fir sapling, twigs of the big pine as brushes (same atlas) |
| grass, grass2, grass3 | props tuftA/B/C | ambientCG Foliage001 / 002 / 006 / 007 (https://ambientcg.com/view?id=Foliage001 ...) | ambientCG (Lennart Demes) | CC0 | 1.6-2.1k / 0.4-0.5k | photographed blades (colour, opacity, normal) on curved blade strips, 6-8 tufts per 1.5 m patch; blade atlas blades_c/_n |
| grassDry | props grassDry | https://polyhaven.com/a/grass_medium_01 , grass_medium_02 (dry_diff) | Rob Tuytel, Rico Cilliers | CC0 | 4.0k / 0.9k | scanned clumps arranged in patches; no longer placed (the cover's dry strips replace it) |
| brush (2 x 8 bushes) | tex brush_c, brush_snow_c (hi 2048 px 0.32 / 0.35 MB, lo 1024 px 0.13 / 0.15 MB) | https://ambientcg.com/view?id=LeafSet005 , LeafSet009 , LeafSet013 , LeafSet024 ; https://polyhaven.com/a/fir_sapling , https://polyhaven.com/a/fir_sapling_medium | ambientCG (Lennart Demes); Rob Tuytel, Rico Cilliers | CC0 | 9 cards / 1 card | `python3 tools/build_brush.py` (tools/plantkit.py): photographed leaves on twigs grown in 3D, scanned firs; fronds, juniper, heather, light and snow are computed by the script |
| cover (sward, 8 strips) | tex sward_c (hi 2048 px 1.9 MB, lo 1024 px 0.6 MB) | https://ambientcg.com/view?id=Foliage001 , Foliage002 , Foliage003 , Foliage004 , Foliage006 , Foliage007 , LeafSet005 , LeafSet020 , LeafSet022 | ambientCG (Lennart Demes) | CC0 | 9-14 cards x 4 / 5-7 x 2 / 2 x 2 | `python3 tools/build_sward.py`: photographed blades, seed heads and leaves composed into 2.4 m strips that wrap around, stored as a ratio to their mean; the flowers of the last strip are drawn by the script |
| cactus0-2 (desert) | cactus.bin / .json, tex cactus_c | none: made by `python3 tools/build_cactus.py` | this project | n/a | 2.7-5.7k / 0.3-0.8k / 0.1-0.35k | ribbed saguaro stems with arms, 8.3-10.3 m, trunk radius of the snag collider |
| fern, fern2 | fernA/B | https://polyhaven.com/a/fern_02 | Rob Tuytel, Rico Cilliers | CC0 | 2.4k / 1.0k | alpha from fern_02_alpha |
| shrub, shrub2 | shrubA/B | https://polyhaven.com/a/shrub_02 | Rico Cilliers | CC0 | 5.2k / 1.6k | |
| weed | weed | https://polyhaven.com/a/weed_plant_02 | Poly Haven | CC0 | 3.0k / 0.8k | |
| deadTree | deadTree | blendkit e8a296ed-99e1-4312-8c51-2a0bf23c7f27 | Joshua Whitney | CC0 | 5.0k / 1.1k | photoscan |
| log, logPine, logTrunk | logLarge, logPine, logTrunk | blendkit 4de77d24..., bd32e89c...; https://polyhaven.com/a/dead_tree_trunk_02 | Joshua Whitney; Poly Haven | CC0 | 1.8-2.8k / 0.45-0.7k | |
| stump, roots | stump, roots | https://polyhaven.com/a/tree_stump_02 , https://polyhaven.com/a/pine_roots | Rob Tuytel | CC0 | 2.2k, 2.4k / 0.55k, 0.6k | |
| twigs | twigs | blendkit b18868f0-2fd3-45cd-9ee8-b165e47d29c9 | PBRPX | CC0 | 1.1k / 0.3k | |
| mossRock, mossRock2, mossRock3 | mossRockA/B/C | https://polyhaven.com/a/rock_moss_set_02 | Poly Haven | CC0 | 1.8k / 0.45k | |
| scrub (desert plants, both kinds) | tex desert_shrubs_c (2048 x 768; hi 242 KB, lo 188 KB) | none: drawn by `python3 tools/build_desert_shrubs.py`, tools/plantkit.py (this project) | - | - | 11-16 cards x 4 / 7-9 x 2 / 2 | near row: creosote and dead branch, brittlebush, bur-sage, prickly pear, bunch grass; far row: the whole plants (three creosotes) |
| boulder, quiver (desert) | boulder, quiver | https://polyhaven.com/a/namaqualand_boulder_02 , dead_quiver_branch_01 | Poly Haven | CC0 | 2.6k, 1.5k | the wild_rooibos_bush scrub in the same bin is no longer loaded |
| litter (forest-floor decals, round 2) | tex litter_c / litter_n (2 x 2 atlas: needle duff, needles + cones, brown leaves, moss), a 1 m ground quad | https://ambientcg.com/view?id=PineNeedles001 , https://ambientcg.com/view?id=ScatteredLeaves009 , https://ambientcg.com/view?id=Moss002 | ambientCG (Lennart Demes) | CC0 | 2 / 2 | `node tools/build_veg_litter.mjs`: needle sprigs scattered sprite by sprite, leaves / moss cut out along their displacement, frayed blob edge; sources in assets-src/veg/acg/ |
| rock, roadStone, branches | assets/models (earlier pass) | rock_07, rock_09, dry_branches_medium_01 (Poly Haven) | Poly Haven | CC0 | | unchanged |

Sizes: assets/veg/trees.bin 3.3 MB, props.bin 4.0 MB, textures 33 MB (hi) / 12 MB (lo) WebP. Not used: Poly Haven grass_medium patches for green grass (wiry, read sparse), vinish / freegameui conifers (rejected, see above). The LOLIPOP Sketchfab packs (CC-BY, login) would still be an upgrade for denser spruce crowns.

## Owner downloads, processed (Dec 4): props + rigged driver (all CC-BY 4.0, credits above)
Sources in assets-src/owner/ (git-ignored). Props: tools/build_owner_props.mjs (same convention as build_extra.mjs:
metres, origin at the base centre, LOD0 / LOD1 with meshoptimizer, WebP 1024 / 512, prune, KHR_mesh_quantization;
the source credit is in each GLB's asset.extras). Collision shapes and mount points: assets/stage_assets.json
"colliders" (box half extents / cylinder radius + height, suggested mass) and "mounts". Every GLB passes the glTF
validator with 0 errors (tent: 1 warning, tangents generated at runtime). Contact sheets: docs/sheets/owner_props_sheet.jpg,
docs/sheets/driver_clips_sheet.jpg, docs/sheets/driver_poses_sheet.jpg.

| runtime file | source / author | source tris | LOD0 / LOD1 tris | KB LOD0 / LOD1 | size (m) | use |
|---|---|---|---|---|---|---|
| props/hay_bale_{0,1}.glb | "Hay bales", Zbrojmistrz | 3060 (pair) | 900 / 300 | 666 / 163 | 0.93 x 0.39 x 0.47 (body; straw cards stick out) | small square bale, alpha-tested straw; stack for chicanes and spectator banks. LOD1 drops the loose straw |
| props/traffic_cone_{0,1}.glb | "Traffic Cones", NotAnotherApocalypticCo. | 19k (set of 31) | 752 / 200 | 407 / 128 | 0.73 high | standard cone, two reflective bands |
| props/traffic_cone_small_{0,1}.glb | same | | 752 / 200 | 407 / 128 | 0.48 high | small cone |
| props/traffic_cone_tall_{0,1}.glb | same | | 752 / 200 | 407 / 128 | 0.94 high | tall cone |
| props/traffic_barrier_panel_{0,1}.glb | same | | 236 / 135 | 397 / 128 | 0.70 x 1.45 x 0.45, face +Z | red/white chevron delineator panel on a rubber foot (turned to face +Z) |
| props/traffic_bollard_{0,1}.glb | same | | 434 / 150 | 400 / 127 | 1.20 high | orange flexible bollard on a foot |
| props/traffic_bar_{0,1}.glb | same | | 220 / 80 | 392 / 123 | 1.05 long (along Z), origin at the centre | yellow/black bar between cones (y 0.69) or panels (y 1.42) |
| props/traffic_cone_lamp_{0,1}.glb | same | | 710 / 201 | 419 / 132 | | amber warning lamp (emissive lens), clamps on a cone top (y 0.61) |
| props/traffic_panel_lamp_{0,1}.glb | same | | 626 / 199 | 416 / 132 | | amber lamp for the panel post (y 1.34) |
| props/tent_canopy_{0,1}.glb | "Tent canopy rectangular", MozillaHubs | 1976 | 1976 / 1954 | 580 / 188 | 6.0 x 2.66 x 7.1, eave 2.2 | service-park / spectator canopy: stylised open frame of thin bars with a blue tiled roof; made double-sided. LOD1 only re-encodes textures (the frame is 2-triangle bars, nothing to simplify) |

Notes:
- The tent model is not a 3 x 4.5 m pop-up gazebo: its proportions (41 x 48 footprint, 15 eave, 18 ridge, in model units)
  give a 1.3 m roof at 3 m width. It was scaled uniformly so the eave is 2.2 m (6 x 7.1 m footprint) instead; it
  reads as an open marquee frame, quite stylised (blue chequered roof). A real pop-up gazebo model is still wanted.
- In the sheet (no environment map) the metallic reflective bands read dark grey and the lamp lenses beige (emissive
  amber washed out by AgX); with the stage IBL the bands brighten. Tune the lens emissiveIntensity at runtime if needed.
- The cone set also holds tipped / stacked cones; the upright exemplars were taken. Pieces share one 1024 atlas
  (each file carries its own copy, ~0.3 MB; LOD1 512).

### Driver glove hands -> assets/characters/hands/left.glb, right.glb (2 314 tris, 25 joints each, 95 KB, MIT)
The WebXR Input Profiles "generic-hand" (Amazon, MIT; npm @webxr-input-profiles/assets 1.0.20, dist/profiles/generic-hand),
the hand Quest-style hand tracking renders: one skinned mesh, 25 joints named and oriented like WebXR XRHand joints
(wrist; thumb metacarpal / proximal / distal / tip; index..pinky metacarpal / proximal / intermediate / distal / tip;
each joint -Z toward the fingertip, +Y the back of the hand). Searched first: Quaternius / Mixamo-style CC0 characters
(the fingers would need the whole body swapped), ReadyPlayerMe (CC-BY-NC avatars); this one has real finger bones,
is tiny and matches the tracked joints one to one. src/people/hands.js: bones flattened under one wrist-frame
group, forward kinematics over the model's own bone lengths; poses rim (fingers round the rim, thumb along it),
lever (fist, thumb over), open, ctrl (trigger curls the index, grip the other three, thumb down on a touched face
button / thumb rest), track (XRHand joint rotations). Racing-glove look by vertex colour (no texture): blue back
(the suit's blue), dark suede palm and finger pads, black cuff with a strap edge. Test sheet: tools/tests/hands.html
(?close: one hand from four sides per pose).

### Driver (rigged here) -> assets/characters/driver_rigged.glb (19 677 tris, 1024 WebP, 692 KB) + driver_rigged_1.glb (4 999 tris, 512, 262 KB)
"car racer driver, T pose" by Chenzoss (19.7k tris, not rigged), CC BY 4.0. tools/rig_driver.mjs rigs it to the
65-bone Mixamo skeleton of anim_library.glb (same bone names, identity rest rotations, T-pose), so the library
clips play on it directly (src/people/driver.js adaptClip scales the Hips translation: 0.836 m rest hips here vs 0.961).
- Height 1.80 m with the helmet, feet on y = 0, facing +Z.
- Joints from landmarks on a dense surface sampling: armpit, thinnest wrist section, knuckles, the thumb lobe,
  crotch, knee, ankle, heel / toe, collar / helmet bottom; spine spaced like the library. The gloves are mitten-like
  (index finger separate, middle / ring / pinky fused): the three fused fingers get their own bones but curl together.
- Weights: distance to bone segments with side / region masks (arms never on the torso, one leg never on the other,
  hands not on the sleeve), Gaussian falloff (18 mm), 4 smoothing passes over the welded mesh, max 4 influences,
  normalised; helmet rigid on the head.
- Clips in the file: Drive (seated, hands at 9 and 3 on a 0.175 m wheel tilted 0.42 rad, right foot on the throttle,
  left by the clutch) and CoDriver (seated, an open pacenote book held palms-up in both hands, head down to read),
  both 4 s loops with a slow breath. Pose space: origin on the seat cushion under the hips, +Z forward;
  wheel / book reference points are in asset.extras.poseRef (wheelCenter [0, 0.455, 0.306], bookCenter [0, 0.396, 0.237]).
- Gloves (Dec 5): the mittens are replaced in the game by rigged five-finger hands (below); loadDriver({ gloves: true })
  drops the mittens and the sleeves below the upper arm, puts a glove hand on each wrist and a new sleeve round it
  (src/people/suit.js). With gloves the model's texture shows on helmet, neck and shoes only.

### Cloth of the overalls -> assets/characters/suit_cloth.webp (512 x 1024, 84 KB, own work)
Made by tools/build_suit.py (numpy, no source pictures): bands for sleeve, trouser leg and body, each wrapping round
its limb. R, G = slope of the cloth round / along the limb (+-0.9), B = light in the folds, seams and knit. Used linear.
- Runtime: src/people/driver.js (loadDriver, setPose, playClip, setHands(left, right, {center, normal}) two-bone IK
  onto the rim with a grip frame, rimPoint / wheelFrame helpers, lookAt with clamped eased head / neck), src/people/ik.js.
- Checked: library clips (Sitting Idle, Wave, Walk, Cheering, Clapping, Squat, Talking On Phone, Pointing) and the
  poses rendered on the rig in Node (CPU skinning, tools/rig_driver.mjs maths) and in headless Chromium
  (docs/sheets/driver_*_sheet.jpg); validator 0 errors.
- Load-time changes (src/people/driver.js, the GLB is unchanged): the quantised skin is turned into float metres;
  arms and legs are lengthened in the bind pose (loadDriver `proportions`, cockpit arm 1.22, leg 1.2: shoulder-wrist
  0.48 -> 0.58 m, hip-ankle 0.70 -> 0.85 m, human lengths for 1.80 m; longer, not thicker, hands / feet keep their
  size); two forearm twist bones (middle, wrist) take the forearm's weights by place along it, so a turned hand
  rolls the forearm instead of wringing the wrist. A better-handed CC0 / CC-BY rigged driver was looked for
  (asset search: Poly Haven, Quaternius, Kenney, BlenderKit, 3dassets, GameCrew library): none with racing gloves and
  real fingers; the gloves stay the model's own (index finger separate, the other three fused).


## LOLIPOP tree packs (owner download, Dec 5): assets/veg/lolipop/ (CC-BY 4.0, credits above)
Sources: assets-src/veg/sf_lolipop_fir/fir_pack.glb, assets-src/veg/sf_lolipop_birch/birch_pack.glb (git-ignored), by LOLIPOP
(https://sketchfab.com/lolipop_1707). Built by `node tools/build_veg_lolipop.mjs [prep|bake|pack|all]` (bake needs the static
server on :8811 and Playwright; bake page tools/bake/lolipopbake.html). Runtime: src/render/lolipop.js `loadLolipopLibrary(q, { band })`
(library keys lpFir1-9, lpBirch1-5, veg.js format). Contact sheet: docs/sheets/lolipop_sheet.jpg (`node tools/lolipopsheet.mjs`).

- One GLB per tree and LOD (`<fir1..9|birch1..5>_lod<n>.glb`): y up, metres (the packs are already real scale: the Sketchfab node
  chain nets to scale 1, checked against the trunk sizes), origin on the ground at the trunk axis 0.2-0.8 m up, LOD nodes share
  local coordinates in the pack (laid out side by side), so every LOD uses the LOD0 node's transform.
- Materials: bark OPAQUE; branches / leaves MASK, cutoff 0.4 (were BLEND: sorting and overdraw); KHR_materials_specular and the
  constant metallic-roughness maps dropped. Textures are not embedded: each GLB points at the shared atlases (EXT_texture_webp,
  `tex/hi/<name>.webp`); hi = source resolution (1024 max, the packs have no 2048 sources), lo = half. Alpha atlases have colour
  dilated into transparent texels. Foliage carries `_CROWN` (crown normal) and `_SHADE` (crown occlusion) per vertex
  (birch atlas bark tiles excluded). Positions / normals / UVs in [0,1] quantized (KHR_mesh_quantization, no decoder).
  glTF validator: 0 errors (warning: tangents generated at runtime).
- Far tier: impostors from tools/bake_impostors.mjs, as the PH trees; the impostor looks up its received shadow one tree size toward
  the sun (no self-shadow of its own quad). The old 8 x 8 octahedral atlases (`tex/*/imp_*`) are used by tools only. The pack's fir billboards (4 side views + top, 512 / 256 px) are `fir*_lod3.glb`; since the game grows its own spruces to the measurements below (src/render/fir.js), no `fir*.glb` or `fir*_bb_*` is loaded any more, and the triangle and size columns of the firs are the pack's.
- Small firs (fir7-9, 1.3-1.5 m) have no impostor and no obstacle (sapling bands).

| tree | height m | crown r (95 %) m | trunk r @1.3 m | tris LOD0 / LOD1 / LOD2 / LOD3 | KB LOD0 / 1 / 2 |
|---|---|---|---|---|---|
| fir1 (large) | 9.29 | 2.12 | 0.205 | 12969 / 6633 / 3268 / 20 | 427 / 232 / 123 |
| fir2 (large) | 9.23 | 2.11 | 0.179 | 9872 / 5228 / 2506 / 20 | 325 / 181 / 95 |
| fir3 (large) | 8.03 | 1.92 | 0.206 | 11786 / 6019 / 3014 / 20 | 385 / 207 / 112 |
| fir4 (medium) | 4.42 | 1.11 | 0.057 | 7844 / 3856 / 1961 / 20 | 267 / 142 / 77 |
| fir5 (medium) | 4.16 | 1.05 | 0.065 | 6813 / 3598 / 2278 / 20 | 232 / 138 / 95 |
| fir6 (medium) | 6.59 | 1.61 | 0.066 | 11581 / 5266 / 2476 / 20 | 373 / 188 / 99 |
| fir7 (small) | 1.53 | 0.73 | 0.020 | 599 / 437 / 318 / 20 | 29 / 22 / 17 |
| fir8 (small) | 1.34 | 0.61 | 0.020 | 583 / 418 / 296 / 20 | 28 / 21 / 16 |
| fir9 (small) | 1.52 | 0.70 | 0.020 | 501 / 390 / 296 / 20 | 25 / 21 / 17 |
| birch1 | 11.85 | 3.26 | 0.180 | 9463 / 5987 / 2972 | 268 / 165 / 82 |
| birch2 | 11.79 | 2.85 | 0.179 | 7641 / 5168 / 2595 | 212 / 136 / 69 |
| birch3 | 12.18 | 3.48 | 0.189 | 14591 / 9890 / 3558 | 396 / 255 / 103 |
| birch4 | 13.54 | 4.27 | 0.189 | 20465 / 13013 / 4508 | 560 / 343 / 133 |
| birch5 (leaning, wide) | 11.60 | 6.60 | 0.355 | 14120 / 9350 / 3376 | 390 / 245 / 98 |

Sizes: GLBs 7.6 MB in all, textures 11 MB hi / 4.4 MB lo (WebP; impostors are most of it). Notes: the firs are 8-9 m at most
(heights as modelled) and stocky (a 0.2 m trunk radius on a 9 m fir); for 15-25 m stands scale the instances, the trunk scales
with them. Birch5 leans far (crown reaches 8.2 m from the trunk).

## Interstate traffic (assets/traffic, assets/tex/*/traffic.webp)

Packed by `tools/pack_traffic.mjs` and `tools/pack_traffic_tex.py`. All adapted: triangles reduced, wheels rebuilt, plates and badges changed, paint made tintable.

- SUV, pickup, minivan, sedan: "Generic passenger car pack" by Comrade1280 (https://sketchfab.com/comrade1280), CC BY 4.0.
- Hatchback: "Suzuki Swift" by Casacade Models (https://sketchfab.com/3d-models/suzuki-swift-218c3c0c6afd4d0eb343bd50d8868fd0), CC BY 4.0.
- Box truck: "LCT 3000 '07" by Daniel Zhabotinsky (https://sketchfab.com/DanielZhabotinsky), CC BY 4.0.
- Sign lettering: Overpass (https://github.com/RedHatOfficial/Overpass), SIL Open Font License 1.1.

## Road cars (assets/cars/saloon97, patrol04; assets/audio/road)

Packed by `tools/road_cars.mjs` and `tools/build_cars.mjs` from the models of the owner's own Yokohama and Interstate games. Makers' badges on separate parts removed (one painted into the patrol car's boot texture remains); needles, mirrors and wheels rebuilt.

- Saloon '97, Highway Patrol '04: **no author or licence is recorded with either source file**, and the saloon's material names suggest it came from another game. Settle this before the game is sold or widely published.
- V8 loops (`lux-*`): "Mercedes G500 V8" by robinkaf, freesound 711876. Bark (`rasp`): marcelweiss, freesound 505321. Siren: "police car siren synthesized dry" by newlocknew, freesound 692525. Licences not verified.
