# Phase 0 references (trace sources and method)

Reference only. Scans and photos are DND / museum material: they are **not** in this repo and never become game textures.

## Sources
| File | URL | Used for |
|---|---|---|
| 1999 guide, four-level plan sheet (scans of 400, 300, 200, 100) | https://davescoldwarcanada.com/wp-content/uploads/2020/04/Bkr-Floor-Plans-4-Levels.pdf | the trace (`pdfimages -png` gives the four plans) |
| 400 Level wall map (photo, labelled) | https://docomomo-ontario.ca/wp-content/blogs.dir/2/files/2016/05/Plan.jpg | 400 room names |
| 2025 visitor map (isometric) | https://diefenbunker.ca/wp-content/uploads/2025/09/Diefenbunker-Museum_Visitor-Map_2025-website.pdf | layout cross-check (not measurable) |
| Fact sheet #1 | https://davescoldwarcanada.com/wp-content/uploads/2020/04/FS-1-Diefenbunker-1.pdf | 155 ft square, 36 pillars, 70 ft deep |
| Accessibility page | https://diefenbunker.ca/accessibility/ | 7 steps down to the morgue, stair lift in stairwell A, OSAX ramps |

The Matterport virtual tour (my.matterport.com/show/?m=JSUticTL3C4) sits behind a Cloudflare bot check and was not used. Finishes and colours (brief §11 step 2–3) still need screenshots from the tour taken by the owner.

## Calibration
- Every scan shows the same 7 × 7 column grid: 36 interior columns, with the inner faces of the outer walls on grid lines 0 and 7 (measured to ±0.03 bay on all four scans).
- Bay = **6.5 m** (estimate): 45.5 m inside, ~154 ft outside with ~0.7 m walls. No source gives the bay; 154–155 ft is the stated outside size.
- `tools/trace_plans.py <scan dir> <out dir>` maps each scan onto plan metres through its measured columns (piecewise linear, absorbs the scanner stretch): 20 px/m rasters.
- `tools/lines.py` finds wall lines in a band, `tools/grid_crops.py` / `grid_full.py` draw the metre grid used to read rooms, `tools/overlay.mjs` draws `levels.mjs` over a scan to check it.

## What is traced (levels.mjs)
- **400:** ring corridor, perimeter offices, Communications Centre, MCC, telephone maintenance, SOR, CE drafting / admin, building systems computer, toll, switchboard, FCC, OLC, machine room A/C 5, washroom, conference room, medical centre, decontamination, undress, vestibule, front entrance lobby, MPOR, Governor General suite, RCMP vault, escape hatch rooms at the NW and NE corners.
- **300:** OSAX area and lobby, west / north / east / centre / south corridors, the room rows 3xx, CBC studio and control, War Cabinet room, military information centre, PM suite, situation centre, 13 minister offices down the east side.
- **200:** dormitories (west), SOQ block (NE), officers' common room, showers, washrooms, barber, laundry, main dining room, WOs & Sr NCOs dining, serving area, kitchen, dry storage / garbage / fridge, machine room, machine mezzanine (open to the 100 Level machine room), fresh air intake.
- **100:** north corridor rooms, saferoom (game: 116A) and store, radiac maintenance, day tank, fire tanks 1–2, diesel fuel storage, main machine room, filter room, sprinkled storage, records vault, stores, refrigerated stores / morgue, elevator motor room, weapons store, the corridor to the Bank of Canada vault through the south wall.
- **Stairs and elevator:** three stairwells and the elevator at the same plan position on every level, from the four scans.

## Estimated / simplified (check on the tour)
- Ceiling heights and floor-to-floor (3.0 m rooms, 2.7 m corridors, 4.5 m floor to floor) are still placeholders. The real stairwells are short (~2.2 × 4.4 m), so with 4.5 m floor to floor the flights come out steep (~42°). A lower floor-to-floor would fix that.
- 200 SOQ block: drawn as 16 rooms in two rows (the plan shows 4-room clusters too small to read).
- 300 small offices (314-x … 344-x) and 400 core partitions follow the scans' main lines, not every cupboard.
- Room names are the plan numbers where readable; game roles (saferoom, food store, CE workshop…) are assigned to real rooms of a fitting size and place.
- Bank of Canada vault: position and corridor length are guesses (the scan cuts off at the sheet edge). Blast tunnel: Phase 6.
- Basement: game addition, same footprint, own layout.

## Finishes from the accessibility tour (text descriptions, paraphrased)
Source: https://360accessibilitygen.com/?tour=65396e123539645c94000329 (18 stops of the same Matterport tour, described for blind visitors; data at /dashboard/ada/api/tour?id=…). No pictures; colours as described.
| Space | Walls | Floor | Other |
|---|---|---|---|
| Blast tunnel | corrugated metal tube | concrete | 387 ft, deflects toward the end; grey concrete room at the inner end |
| Corridors (general) | cream | — | black trim round doorways, dark grey door frames in places |
| Welcome desk (inside the tunnel) | grey-walled desk area | — | guard post facing the tunnel |
| Decontamination | cream | — | two doorways, clothes chute in the wall |
| Medical centre | white | — | blue-green doors and cabinets, glass counter; beds chained to the floor |
| Message Control Centre | cream corridor | — | black-trim door, pass-through slot to the next room |
| Emergency transmitter room | — | brown | dark grey frames and barrier, big dark metal cabinets |
| Situation centre (EMGOVSITCEN) | orange stripe on the wall | — | grey desks, orange chairs, blue / cream maps |
| War Cabinet | — | — | brown desks; ceiling of white and clear square tiles; TVs hung from the ceiling |
| OSAX | — | white square raised floor | two cream pillars, metal-lined (TEMPEST) room |
| Women's quarters (300) | cream | — | dark light switch; twenty such dormitories on the 300 Level, 4–6 women each |
| CBC studio | — | — | green chalkboard, black square trim, exit sign over a black-trim door |
| PM suite | cream | — | secretary's office at the front, PM's office, bedroom, bathroom with shower |
| Cafeteria (200) | — | green square tiles | one purple and one white column, wall mural of the Bow River |
| CANEX | silver partition | brown square tiles | orange-brown counter top, cream sides |
| Machine room (100, two storeys) | — | grey, yellow/black striped edges | four light green Mirrlees diesels, orange steel stairs to the upper level; lowest point 75 ft down |
| Cold storage / morgue | white | brown-grey | chain-link partition with a door, freezer room; concrete lip at the entrance |
| Bank of Canada vault corridor | light grey | dark brown | red pipes up to the ceiling, silver vault door, smaller pressure door beside it, corner mirrors |

## Tour photos from the owner (2026-12-02, upper level, entrance to stair hall)
Reference only (kept out of the repo). What they show:
- **Blast tunnel**: corrugated steel arch (~15 cm deep ribs, bolted seams; painted grey above, brown-dirty below ~1 m), broom-finished concrete floor, raised walkways both sides with yellow-painted kerbs, cross drain grates every ~10 m, pipe run (grey + red fittings) on the right wall, caged bulkhead lamps on the crown. Outer portal: grey panelled double doors, purlin roof with insulation over the ramp.
- **Inner portal**: concrete headwall round the arch, EXIT sign, pull station, painted ceiling slab with board-form joints, conduits and pipes painted white.
- **Corridor to the blast doors**: bare concrete walls and floor (cracked, sealed, glossy, rust stains), "ENTRANCE | ENTRÉE →" in green 3-D stencil letters, yellow corner bumpers, a rolling steel fire shutter with a chain-drive motor box, grey steel doors with a vision panel and push bar, hanging wire cable baskets, caged lamps.
- **Blast doors**: pair of black steel leaves ~0.3 m thick, bolt rows on the hinge edges, lever handles, CAUTION plates, yellow/black stripes at the foot; grey steel frame; inner grey steel doors with push bars; stair hall behind is white with a light floor.
- **Decontamination door**: thick white-painted steel leaf on a heavy grey frame, CAUTION "do not push door while in operation", letter-slot vents top and bottom, rusted edges.
- **Vault vestibule**: dark blue-grey bank vault door (bolt row on the edge, plaque, handle box), cream walls, black rubber cove base, light speckled vinyl tile floor, black runner mats, white egg-crate fluorescent troffer, three alarm bells, intercom, CCTV camera, conduits on the ceiling.

## Matterport dollhouse views from the owner (2026-12-02)
The tour has 5 floors: 400, 300, 200, 100 and "Floor 1" (the machine room's lower storey).
- **400**: a ring of rooms round a square middle that was never scanned. The blast tunnel joins one corner of the ring, runs straight off at an angle to the surface portal building beside the helipad, and passes the outside of the ring before it deflects. Corridors have light vinyl floors with blue floor arrows and cream walls with a black base. A classroom has a chalkboard, a pale-blue column and pale chairs. The medical rooms have light blue-grey floors and long counters.
- **300**: a dense block of offices with straight corridors, white/cream walls and small red columns or pipes at the corridor sides.
- **200**: the cafeteria sits under 300. It has a teal/blue checkerboard tile floor and a grid of square columns, and its ceiling is visibly lower than the open machine room's.
- **100**: a long concrete corridor runs out to the Bank of Canada vault, a big separate concrete box, which confirms the vault sits outside the main square. The stair hall is blue-painted with a light floor. The machine room is two storeys tall, with orange steel stairs, red pipes, light green diesel engines and yellow/black edges. Below it are the dorm-like rooms with lockers.

## Tour photos, batch 3 (2026-12-02)
- **Welcome desk** (400, just inside the blast doors): drop ceiling of 2×2 ft tiles with flat lay-in lights, light grey 12 in floor tiles, a granite-look desk front with a WELCOME / BIENVENUE band and a glass screen, and grey radio-rack exhibits on the wall behind.
- **Decon / blast door sequence**: the white blast leaf (~2.2 m tall) sits in a steel frame with a raised steel threshold and a recessed floor mat. Beyond it is the cream vestibule (alarm bells, troffer, vault door), then the welcome desk.
- **Blast door bay**: the grey steel door posts are ~0.3 m square and rust-streaked; doors swing into a bare concrete bay with caged bulkhead lamps.
- **200 / 300 corridors**: cream walls with a black vinyl base and conduit runs at the ceiling. Floors are beige/brown parquet-pattern vinyl tiles (12 in, alternating grain). The red riveted steel door "242-A FIRE EQUIPMENT ROOM NO 1" has strap hinges and dogging levers, and there is a red EXIT / SORTIE sign.
- **Stair 3**: steel pan stairs with blue-painted risers and white treads/soffits, and a slotted steel strut post. A wall stencil reads "STAIRS 3 ESCALIERS / LEVEL 200 ÉTAGE". The lower wall is painted blue to ~1.2 m with white above. There is a wheelchair stair lift and the landing floor is parquet vinyl. Flights look like ~10-11 risers per half, so floor to floor is ~3.6-3.9 m.
- **Mushroom columns** (100 / vault level): square concrete columns with a conical flared foot (~1.2 m across), board-formed concrete walls with pour lines, and a dark, cracked, glossy sealed floor. Track spots, red sprinkler pipe and conduit hang under a bare slab.
- **Bank of Canada vault**: a round-cornered stainless vault door (~1.2 × 2.1 m, ~0.4 m thick) with a row of bolt lugs, two combination dials top and bottom, and big barrel hinges. The stepped stainless frame is set in a board-formed concrete wall. Behind the door is a checker-plate threshold, then a concrete room. The floor outside is rust-brown stained concrete, with red pipes, an insulated duct and a wall phone.
