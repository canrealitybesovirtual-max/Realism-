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

## Not done
- KTX2 / Basis: no `toktx` / `basisu` in this environment. The loader path (KTX2Loader + vendored transcoder) is ready; run toktx on assets/tex to switch. WebP keeps download small but not GPU memory.
- boulder_01 rejected (66k tris, does not simplify).

## Uploaded photogrammetry (CC-BY 4.0: attribution required)
By SPLEEN VISION (https://sketchfab.com/spleen.vision), CC-BY 4.0:
- "detailed gravel" https://sketchfab.com/3d-models/detailed-gravel-85943973a9774c0dbf4db3be9de0005f -> scan_gravel (0.75 m tile, 37 mm relief): gravel road surface, shoulders.
- "muddy road with tire tracks" https://sketchfab.com/3d-models/muddy-road-with-tire-tracks-23de5f8d88ee42308d53eaae4accaf43 -> scan_mud (1.29 x 2.15 m, 126 mm relief): mud surface, tyre tracks run along the road.
- "long detailed country road" https://sketchfab.com/3d-models/long-detailed-country-road-9caebdd975ed4d5d85fcc747406a96d6: covered strip only 0.3 m wide in top view, not used.
"Race Track: Forest Loop Raceway" by Nicholas-3D (CC-BY 4.0): a concept image only; used as the mood reference for the wet tarmac biome.
Pipeline: copy the GLBs to assets-src/scans/, open tools/bake/bake.html through a local server (top-down colour + height render), then python3 tools/build_scans.py.
These credits must appear in the game's credits screen.
