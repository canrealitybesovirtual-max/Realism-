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
