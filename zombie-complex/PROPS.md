# Props: how they are optimized and placed

Use this when adding props. Every prop goes through the same pipeline, so a new one costs about what the table
below shows.

## 1. Getting a model
- **Sources:** Poly Haven (CC0) via the 1k glTF download, or a user GLB (Sketchfab CC-BY: credit it in
  `models/CREDITS.txt`). Weapons, grenades and ammunition are excluded (the owner adds their own).
- **Add one line to `LIST`** in `tools/import_polyhaven.mjs`:
  `[key, source id, yaw, wall-mounted, scale, tilt about x, triangle budget]`.
  - Yaw turns the model so its front faces +z.
  - A wall item's back sits on z 0.
  - Tilt lays a tool flat.
  - The budget is optional.
- **Run** `node tools/import_polyhaven.mjs <download folder>`, then check the front and side views with
  `tools/ph_preview.html?only=<key>` (`&lod=far` shows the far level). Fix the yaw or tilt and run it again.

## 2. What the importer does (the optimization)
1. Applies the node transforms, turns the model to face +z, stands it on y 0, and merges it per material.
2. **Near level:** meshoptimizer's attribute-aware simplifier keeps normals and UV seams, down to a budget set by
   size:
   - under 0.4 m: 700 triangles
   - up to 1 m: 1500
   - up to 1.6 m: 3000
   - bigger: 4500
   - A budget in `LIST` overrides these. Small clutter uses 200-900.
   - If a budget can't be reached, it retries with more error, then in Permissive mode.
3. **Far level:** a fifth of the near level, drawn past 5 m. It casts no torch shadow.
4. **Textures** are 256 / 512 / 1024 px by the model's size, and by each part's size (128-512 px for small parts).
   - Base colour is JPEG (PNG when there is alpha), and so is the normal map.
   - Roughness, metalness and AO share one ARM texture.
   - Half-size copies go in `models/ph/q/`.
5. Indexed geometry (16-bit where it fits), all in one `ph.bin`. Sizes and shelf / top heights go to
   `props-dims.mjs`, which placement uses.

## 3. At runtime (zc-props.mjs)
- **Instancing:** one InstancedMesh per kind, material and LOD. Only the instances seen this frame are packed in;
  hidden ones cost nothing.
- **Seen-only drawing:** an instance is drawn only when its room is drawn and its bounding sphere overlaps the screen
  rectangle the doorways narrow that room to.
  - Things under ~0.4 % of their distance across are not drawn.
  - Small things are not drawn past 14 m.
- **Texture streaming:**
  - Placeholders first, so the shader never changes.
  - Half size once a room with the kind is near.
  - Full size within reach (3.5 m).
  - Freed 12 s after you leave.
  - A kind not shown yet gets the half size first and jumps the upload queue.
  - Uploads take up to ~3 ms a frame.
- **Things on a holder** (shelf stock, desk and bench tops, things on beds) carry `par` and are drawn only once
  their holder's textures are in. Nothing floats while a shelf loads.
- **Light:** each instance gets two baked light samples (normal / blackout) from `tools/bake_light.mjs`.

## 4. Placement rules (zc-build.mjs, furnishing)
- **Rooms by use:** each room gets a profile from its name and type (stores, food, bigstore, saferoom, bunk,
  records, weapons, workshop, office, radiac, morgue, plant, machine room, basement stores, washroom).
- **Wall groups:** a profile's weights (`PROF`) pick wall groups. Examples: rack, boxes, crates, drums, beds, desk,
  bench, bookshelf, cart, milk crates, gas.
  - Walls are walked in a seeded shuffle, so the same layout comes back every time.
  - Most of the door wall is kept free.
- **Variety:**
  - Each group has a cap per room (`gCap`, default 2; racks 4-6 in stores, beds 8 in bunks).
  - Shelves never get three of the same thing in a row.
- **Small things on shelves** come from the room's list (`SMALL`) and fit the shelf's clear height and depth.
  Benches, desks and radio desks get their own sets of items.
- **Nothing overlaps:**
  - Every floor item tests its footprint against what is already placed and every collider.
  - Floor items stay clear of doors (+1 m) and columns (+0.7 m), and get a collider.
  - Wall-hung items (sinks, clocks, boards, gas masks) keep 0.75 m apart.
- **Columns** are not built within 1.9 m in front of a door opening, or near a fire door or blast door.
- **After placing**, rebake the light (`node tools/bake_light.mjs`), then run `node test.mjs`.

## 5. Every prop
Triangles are near / far. Texture is the base colour size in px. Size is metres, w x h x d.

| key | source | size | triangles | texture | placed in |
|---|---|---|---|---|---|
| rack | worn_metal_rack | 0.92 x 1.90 x 0.60 | 4500 / 896 | 1024 | store / food / saferoom / records / workshop walls; shelves stocked from the room's list |
| cardboard | cardboard_box_01 | 0.39 x 0.34 x 0.52 | 1500 / 304 | 512 | shelf stock; wall stacks of 1-3 |
| pcrate | plastic_crate_02 | 0.51 x 0.25 x 0.41 | 2308 / 1234 | 512 | shelf stock; stacks of 1-4 |
| mcrate | old_military_crate | 1.81 x 0.30 x 0.98 | 4470 / 1159 | 1024 | stores, weapons room |
| wcrate | wooden_military_crate | 1.24 x 0.47 x 0.52 | 3453 / 942 | 512 | stores, weapons room |
| jerry | metal_jerrycan_green | 0.36 x 0.50 x 0.17 | 1816 / 512 | 512 | plant rows of 2-4 |
| drum | barrel_03 | 0.63 x 0.93 x 0.64 | 1473 / 308 | 512 | plant / machine / basement rows of 2-3 |
| drumR | Barrel_01 | 0.56 x 0.88 x 0.56 | 1499 / 300 | 512 | as drum |
| drumP | Barrel_02 | 0.49 x 0.88 x 0.48 | 1500 / 300 | 512 | as drum; morgue |
| chest | metal_tool_chest | 0.69 x 0.65 x 0.41 | 1499 / 485 | 512 | workshop, machine room |
| toolcart | tool_cart | 1.27 x 0.96 x 0.75 | 4250 / 1051 | 512 | workshop, plant |
| vice | bench_vice_01 | 0.20 x 0.28 x 0.40 | 738 / 540 | 256 | on workbenches |
| toolbox | metal_toolbox | 0.40 x 0.30 x 0.27 | 2134 / 401 | 512 | workbench, shelves |
| stool | metal_stool_02 | 0.45 x 0.46 x 0.47 | 1560 / 460 | 512 | in front of workbenches |
| welder | portable_welding_cart | 0.84 x 1.56 x 0.66 | 4636 / 751 | 1024 | workshop, machine room |
| desk | metal_office_desk | 2.00 x 0.79 x 0.95 | 4500 / 899 | 1024 | offices (+ chair), workshop bench (+ stool), radiac radio desk |
| chair | SchoolChair_01 | 0.57 x 1.01 x 0.68 | 3000 / 644 | 512 | in front of desks |
| filing | vintage_wooden_drawer_01 | 1.72 x 1.09 x 1.01 | 4500 / 1284 | 1024 | offices, records, radiac |
| radio | vintage_radio_transceiver | 0.57 x 0.43 x 0.41 | 2949 / 1568 | 512 | radio desks |
| meter | retro_multimeter | 0.22 x 0.28 x 0.20 | 851 / 461 | 256 | workbench, radio desk, shelves |
| clock | wall_clock | 0.32 x 0.32 x 0.05 | 853 / 352 | 256 | offices, radiac, saferoom, workshop walls |
| bed | old_bed_frame | 0.91 x 1.20 x 2.00 | 4430 / 900 | 1024 | bunks, saferoom, morgue (head on the wall) |
| medbox | medical_box | 0.53 x 0.10 x 0.35 | 1499 / 343 | 512 | shelves, desks, beds |
| gasmask | old_gas_mask | 0.21 x 1.13 x 0.31 | 3000 / 600 | 512 | saferoom, weapons walls |
| gallon | plastic_bottle_gallon | 0.17 x 0.27 x 0.13 | 758 / 224 | 256 | shelves, desks |
| wheelchair | wheelchair_01 | 0.82 x 1.10 x 1.09 | 3177 / 1144 | 512 | morgue |
| panel | power_box_01 | 0.46 x 0.50 x 0.40 | 1475 / 460 | 512 | plant / machine / workshop walls |
| jbox | utility_box_01 | 0.52 x 1.12 x 0.43 | 3000 / 600 | 512 | plant, machine room |
| bin | metal_trash_can | 1.78 x 0.91 x 0.56 | 4532 / 1278 | 1024 | plant |
| tub | industrial_pastic_container | 0.46 x 0.42 x 0.63 | 1487 / 591 | 512 | stores, basement |
| wetsign | WetFloorSign_01 | 0.30 x 0.63 x 0.36 | 228 / 228 | 512 | basement floor |
| boots | rubber_boots | 0.89 x 0.37 x 0.27 | 1846 / 1042 | 512 | basement floor |
| alarm | fire_alarm | 0.10 x 0.14 x 0.03 | 1030 / 389 | 256 | corridors |
| wrench | pipe_wrench | 0.08 x 0.03 x 0.41 | 1500 / 402 | 512 | workbench, workshop / plant shelves |
| torch | signal_flashlight | 0.07 x 0.15 x 0.04 | 892 / 504 | 256/128 | shelves, desks, beds |
| toilet | prison_toilet | 0.48 x 0.88 x 0.69 | 1500 / 440 | 512 | washroom stalls |
| sink | metal_sink | 0.45 x 0.54 x 0.39 | 1971 / 517 | 512 | washrooms, saferoom, workshop, morgue (wall-hung) |
| fluo | fluo_lamp | 0.13 x 0.09 x 1.26 | 2999 / 594 | 512 | room ceiling grid |
| jaildoor | jail_door | 1.01 x 2.40 x 0.14 | 3044 / 900 | 1024 | every stair door leaf |
| odoorA | office_door_a | 1.20 x 2.35 x 0.17 | 1576 / ~320 (+ mirrored back lever) | 1024 | room doors (name plate relabelled per room) |
| odoorB | office_door_b | 1.20 x 2.35 x 0.17 | 1576 / ~400 (+ mirrored back lever) | 1024 | store / plant / armoury / food room doors |
| bunkerdoor | bunker_door | 1.44 x 2.34 x 1.26 | 4902 / 892 | 1024 | Bank of Canada vault |
| propane | propane_tank | 0.34 x 0.55 x 0.34 | 1499 / 414 | 512 | gas group (stores, plant) |
| lpg | small_lpg_tank | 0.41 x 0.64 x 0.41 | 2196 / 598 | 512 | gas group |
| handtruck | hand_truck | 0.59 x 1.40 x 0.69 | 1799 / 365 | 1024 | big stores |
| pjerry | plastic_jerrycan | 0.27 x 0.32 x 0.34 | 738 / 372 | 256 | shelf stock |
| pbin | plastic_container | 0.90 x 0.43 x 0.63 | 1500 / 590 | 512 | stores, basement |
| cement | cement_bag | 0.46 x 0.18 x 0.70 | 844 / 300 | 512 | stores, basement; stacks of 1-4 |
| trashbag | trashbag | 0.53 x 0.57 x 0.46 | 2044 / 490 | 512 | stores, plant |
| compressor | old_military_compressor | 1.68 x 1.18 x 0.60 | 3735 / 1625 | 1024 | workshop, machine room |
| genset | portable_generator | 0.82 x 0.58 x 0.56 | 3461 / 2067 | 512 | plant, machine room |
| drillpress | old_drill_press | 0.53 x 1.05 x 0.61 | 4099 / 585 | 512 | workshop |
| oiltin | oil_tin | 0.12 x 0.20 x 0.15 | 364 / 206 | 256 | shelves, workbench |
| cleantin | cleaner_tin_01 | 0.09 x 0.13 x 0.09 | 550 / 418 | 256 | shelves, workbench |
| crowbar | crowbar_01 | 0.04 x 0.56 x 0.13 | 316 / 94 | 512 | imported, not placed yet |
| sledge | sledgehammer_01 | 0.21 x 1.01 x 0.09 | 400 / 81 | 512 | imported, not placed yet |
| cutters | bolt_cutters_01 | 0.15 x 0.80 x 0.04 | 608 / 166 | 512 | imported, not placed yet |
| ladder | wooden_ladder | 0.96 x 1.33 x 0.50 | 1800 / 360 | 1024 | big stores, workshop |
| broom | plastic_broom | 0.42 x 1.20 x 0.57 | 1868 / 179 | 512 | washrooms |
| dustpan | dustpan | 0.33 x 0.10 x 0.37 | 378 / 188 | 256 | washrooms |
| plunger | plunger | 0.17 x 0.42 x 0.17 | 317 / 167 | 512 | washroom stalls |
| bleach | bleach_bottle | 0.09 x 0.29 x 0.06 | 303 / 155 | 256 | washrooms, plant shelves |
| cleaner5 | multi_cleaner_5_litre | 0.22 x 0.30 x 0.11 | 474 / 272 | 256 | washrooms |
| crt | television_02 | 0.40 x 0.41 x 0.35 | 1500 / 323 | 512 | imported, not placed yet |
| clipboard | clipboard | 0.23 x 0.04 x 0.34 | 296 / 154 | 256 | desks, radio desks |
| binder | binder_notebook | 0.58 x 0.03 x 0.20 | 711 / 393 | 512 | desks, records shelves |
| stapler | vintage_stapler | 0.21 x 0.10 x 0.05 | 546 / 381 | 256 | desks |
| notepads | office_notepads | 1.10 x 0.02 x 0.66 | 200 / 56 | 512 | imported, not placed yet |
| instrument | vintage_spacecraft_instrument | 0.41 x 0.27 x 0.20 | 1559 / 795 | 512 | radiac desks |
| microscope | industrial_microscope | 0.21 x 0.46 x 0.50 | 1546 / 873 | 512 | imported, not placed yet |
| chemset | chemistry_set | 1.08 x 0.43 x 0.35 | 1583 / 416 | 512 | imported, not placed yet |
| crutches | vintage_crutches_01 | 0.38 x 1.60 x 0.20 | 1200 / 268 | 1024 | morgue |
| cigs | cigarette_pack | 0.06 x 0.10 x 0.03 | 775 / 692 | 256 | desks, saferoom shelves |
| thermos | plastic_thermos | 0.14 x 0.32 x 0.11 | 400 / 252 | 256 | desks, shelves |
| mousetrap | mousetrap | 0.06 x 0.02 x 0.10 | 468 / 136 | 256 | corridors |
| cctv | security_camera_01 | 0.17 x 0.29 x 0.55 | 1261 / 554 | 512 | corridors every 30 m |
| oilcan | small_oil_can_01 | 0.27 x 0.24 x 0.10 | 516 / 318 | 256 | workbench; workshop / plant shelves |
| lube | lubricant_spray | 0.07 x 0.17 x 0.07 | 586 / 334 | 256 | workbench; workshop / plant shelves |
| rustcan | can_rusted | 0.12 x 0.15 x 0.12 | 654 / 446 | 256 | stock / food / work / plant shelves |
| mjerry | metal_jerrycan | 0.35 x 0.46 x 0.17 | 1127 / 579 | 512 | stores, plant, weapons rows of 1-3; shelves |
| cwrench | combination_wrench | 0.06 x 0.34 x 0.02 | 200 / 138 | 256 | workbench |
| awrench | adjustable_wrench | 0.07 x 0.03 x 0.25 | 459 / 260 | 256 | workbench, workshop shelves |
| screwdrivers | screwdrivers_02 | 0.10 x 0.03 x 0.27 | 456 / 146 | 256 | workbench, workshop shelves |
| tape | measuring_tape_01 | 0.04 x 0.07 x 0.17 | 386 / 270 | 256 | workbench, workshop shelves |
| hacksaw | rusted_hacksaw | 0.50 x 0.03 x 0.11 | 400 / 136 | 512 | workbench |
| pipelamp | industrial_pipe_lamp | 0.18 x 0.36 x 0.26 | 1459 / 398 | 256 | workbench and desk lamp |
| stool3 | metal_stool_03 | 0.46 x 1.02 x 0.47 | 1200 / 310 | 512 | workshop, radiac |
| scart | industrial_storage_cart | 1.60 x 1.38 x 1.10 | 1972 / 960 | 1024 | workshop, machine room, stores; shelves stocked |
| drainc | drain_cleaner | 0.17 x 0.18 x 0.06 | 473 / 286 | 256 | workshop / plant shelves |
| manhole | water_manhole_cover | 0.69 x 0.07 x 0.69 | 964 / 665 | 512 | plant / machine room floor (drain cover, flush) |
| pcrate3 | plastic_crate_03 | 0.48 x 0.27 x 0.27 | 7768 / 4748 | 512 | milk-crate stacks (stores, food, basement); shelves |
| bcrate | plastic_crate_01 | 0.30 x 0.26 x 0.41 | 5096 / 3242 | 512 | as pcrate3; stock shelves |
| suitcase | vintage_suitcase | 1.61 x 0.57 x 0.24 | 1804 / 1204 | 1024 | bunks, saferoom (luggage pair) |
| kettle | vintage_electric_kettle | 0.32 x 0.30 x 0.25 | 1104 / 683 | 256 | saferoom shelves, desks |
| searchlight | portable_searchlight | 0.17 x 0.18 x 0.25 | 1822 / 1047 | 256 | saferoom / weapons shelves |
| mthermos | modified_thermos | 0.14 x 0.31 x 0.10 | 664 / 338 | 256 | desks, saferoom shelves, beds |
| pot | pot_enamel_01 | 0.26 x 0.18 x 0.18 | 700 / 460 | 256 | food / saferoom shelves |
| jug | jug_01 | 0.28 x 0.21 x 0.17 | 500 / 322 | 256 | food shelves |
| bunsen | bunsen_burner | 0.14 x 0.17 x 0.14 | 916 / 443 | 256 | radiac desks |
| circuit | circuit_board | 0.40 x 0.08 x 0.40 | 1283 / 675 | 512 | radiac desks, workshop shelves |
| binoculars | binoculars | 0.17 x 0.07 x 0.29 | 1224 / 693 | 256 | saferoom shelves, beds |
| magnifier | magnifying_glass_01 | 0.13 x 0.27 x 0.03 | 490 / 329 | 256 | workbench, radio desks |
| specs | round_spectacles | 0.16 x 0.05 x 0.15 | 727 / 346 | 256 | desks, beds |
| bookshelf | wooden_bookshelf_worn | 1.37 x 2.06 x 0.58 | 2000 / 400 | 1024 | records, offices, saferoom; shelves stocked |
| cabinet | painted_wooden_cabinet_02 | 1.00 x 2.57 x 0.72 | 900 / 254 | 1024 | offices, records, radiac, morgue, saferoom, bunks |
| cigcase | cigarette_case | 0.32 x 0.02 x 0.10 | 529 / 360 | 256 | desks |
| medtape | medical_tape | 0.04 x 0.03 x 0.04 | 346 / 228 | 128 | morgue beds, saferoom shelves |
| zf1 | zombie_female1 | 1.67 x 1.76 x 0.27 | 9159 / 2434 | 1024/512 | test lineup |
| zwoman | zombie_woman | 1.67 x 1.73 x 0.25 | 9085 / 1886 | 1024 | test lineup |
| zgirl | zombie_girl | 1.72 x 1.77 x 0.32 | 9786 / 2242 | 1024/512 | test lineup |
| human | human_female | 0.62 x 1.73 x 0.35 | 16204 / 7123 | 1024/512/256/128 | test lineup |
