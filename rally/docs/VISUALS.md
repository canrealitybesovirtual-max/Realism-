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
| Cascaded shadow maps | sun | 3 x 2048, 240 m | 2 x 1024, 70 m |
| Height fog + aerial perspective + sun in-scatter | all materials (fog chunk) | yes | yes |
| AgX tone mapping | renderer | yes | yes |
| GTAO, bloom, SMAA | post chain | yes | no (baked AO instead) |
| Road parallax from scan height | road shader | < 30 m | < 30 m |
| Foliage translucency, wind | foliage shaders | yes | yes |
| Octahedral impostors | trees beyond LOD1 | yes | yes |
| Horizon terrain (coarse, canopy raised) | > streamed radius | 9 km | 4 km |
| Instancing per chunk, chunk LOD rings, frustum culling | vegetation | yes | yes |
| Texture sizes | WebP 1024 hi / 512 lo, KTX2 when toktx is available | hi | lo |

## How it is checked
`?auto&quality=pc|quest&nocount&at=<metres>` places the car on the stage. Screenshots at fixed spots are
compared with real photos of forest gravel stages; any area that reads fake is a bug.
