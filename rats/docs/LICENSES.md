# Asset sources (all free)
- street_rat.glb: "Street Rat" by Sean Buckley, Poly Haven, CC0. https://polyhaven.com/a/street_rat
- cage_table.glb: "Wooden Table 02" by Serhii Khromov, Poly Haven, CC0. https://polyhaven.com/a/wooden_table_02
- rat_cage.glb: "Bird Cage" by GenPolygon, BlenderKit, CC0. Wires rebuilt and a door added. https://www.blendkit.com/asset-gallery-detail/6558ecc3-627e-45d5-9db9-33999e2eb557/
- rat_animations.glb: "Rat" by br-n518, OpenGameArt, CC0. https://opengameart.org/content/rat-0
- bedroom.glb: "Neoclassic bedroom" by polimesh, BlenderKit, Royalty Free. Simplified and textures baked. https://www.blendkit.com/asset-gallery-detail/23caa39b-e0f2-4cf3-bff7-cd77e70d82fb/
- laptop.glb: "Laptop 14 inches Aluminium" by Demycs, BlenderKit, Royalty Free. https://www.blendkit.com/asset-gallery-detail/e68dc9f3-b6cb-4088-9960-6ec8182c1871/

Royalty Free items: check BlenderKit's licence page before selling the game or sharing the model files on their own.

# Cage, items and bedding (`app/public/assets/cage`, built by `app/tools/cage`)
- cage.glb and the bar list (`app/src/world/data/wires.json`): from rat_cage.glb above (CC0), only its tray, handle and door clips are used, thinned.
- wood_c / wood_n: "White Maple Veneer", Poly Haven, CC0. https://polyhaven.com/a/white_maple_veneer (recoloured to oiled birch)
- fleece_c / fleece_n: "Polar Fleece", Poly Haven, CC0. https://polyhaven.com/a/polar_fleece (turned to neutral grey, tinted in game)
- card_c / card_n: "Paper004", ambientCG, CC0 1.0. https://ambientcg.com/view?id=Paper004 (recoloured to kraft board)
- wood_d, fleece_d, card_d (close-up grain, fibres and pulp): made for this game (`app/tools/cage/details.py`).
- soil_c / soil_n: "Ground048", ambientCG, CC0 1.0. https://ambientcg.com/view?id=Ground048 (darkened)
- paper, hemp and aspen bedding (_c, _nh, fluff_*): made for this game, rendered from modelled pieces in Blender (`app/tools/cage/bake_bedding.py`,
  `bake_fluff.py`).
- Bowl, bottle, wheel, tunnels, hammock, nest box, chew branch, dig box, shelf, ramp, rope, lever box, platforms, ball, treats, nesting and maze: modelled in code for this game (`app/src/world/look`).

# Sounds (`app/public/assets/sfx`, built by `app/tools/sfx.py`)
Each source page was checked for the CC0 deed on 2026-12-23. The sounds not listed (paw resonances, landings, wheel, bottle ball, peeps, field crickets, interface notes, room tone, reverb) are synthesised by us.
- trackpad: "Mac Book Pro Track Pad Click.aif by MegaPenguin13", CC0 1.0. https://freesound.org/s/118206/
- pouring food: "Sunflower seed pour.wav by xenognosis", CC0 1.0. https://freesound.org/s/137243/
- squeaks and chirps: "ratSqueak.wav by Zabuhailo", CC0 1.0. https://freesound.org/s/143125/
- chewing: "rat gnawing a rusk.wav by Zabuhailo", CC0 1.0. https://freesound.org/s/143250/
- bruxing: "ratbrux.wav by Reitanna", CC0 1.0. https://freesound.org/s/219140/
- filling the bottle: "water_bottle_fill.wav by j1987", CC0 1.0. https://freesound.org/s/335755/
- paper rustle: "Tissue Paper .wav by zmadyun", CC0 1.0. https://freesound.org/s/344244/
- lamp switch: "Bedside Lamp Switch by PotatokingXII", CC0 1.0. https://freesound.org/s/352866/
- sniffing: "Sniffing Dog.wav by ritaclare", CC0 1.0. https://freesound.org/s/353107/
- bubble in the bottle: "Single Water Bubbles by Kinoton", CC0 1.0. https://freesound.org/s/395556/
- street: "Atmo_Quiet_Street_Night.wav by LamaMakesMusic", CC0 1.0. https://freesound.org/s/403489/
- rain: "Rain in a window by User391915396", CC0 1.0. https://freesound.org/s/416209/
- cloth rustle, curtain: "Cloth Rustle 2.wav by zazz.sound.design", CC0 1.0. https://freesound.org/s/435290/
- cage door: "ouverture fermeture cage.WAV by RanneM", CC0 1.0. https://freesound.org/s/478030/
- clicker: "clicker_training.wav by EricsSoundschmiede", CC0 1.0. https://freesound.org/s/513862/
- digging, bodies moving in the bedding: "Hamster Making a Nest by karinalarasart", CC0 1.0. https://freesound.org/s/541229/
- claw ticks for every footstep: "Claws animal (foley) by Nakhas", CC0 1.0. https://freesound.org/s/569255/
- cage door: "Open and closing hamster cage.wav by GH0STY_XD", CC0 1.0. https://freesound.org/s/594453/
- footsteps on wood: "Barefoot Walking Footsteps on Wood by sillygrizzlies", CC0 1.0. https://freesound.org/s/635054/
- lever: "light switch wall6.flac by kyles", CC0 1.0. https://freesound.org/s/637671/
- distant crickets: "Nebraska Crickets by rifualk", CC0 1.0. https://freesound.org/s/648470/
- steps in bedding, digging: "Animal Footsteps by IENBA", CC0 1.0. https://freesound.org/s/658429/
- curtain: "curtains drawn.wav by vestibule-door", CC0 1.0. https://freesound.org/s/668998/
- lid of the nest box: "Little Wooden Box Opening And Closing by arduenn", CC0 1.0. https://freesound.org/s/676420/
- daytime outside: "suburban background atmo with garden and birds by Garuda1982", CC0 1.0. https://freesound.org/s/691629/
- scratching, washing: "Petting-scratching a cat by Sadiquecat", CC0 1.0. https://freesound.org/s/695629/
- squeals: "20240319_142259_1 distressed rat by macohibs", CC0 1.0. https://freesound.org/s/728086/
- two fingers on the roof: "SingleKnock_Wood by NoisyRedFox", CC0 1.0. https://freesound.org/s/742356/
- sneezes: "Kitten sneezes by RavenWolfProds", CC0 1.0. https://freesound.org/s/742465/
- lapping, licking while washing: "01 cat drinking by lake_constance", CC0 1.0. https://freesound.org/s/791359/
- pups: "Rodents - Brown Rats; Several Babies Squeaking, Close Perspective by TheKingOfGeeks360", CC0 1.0. https://freesound.org/s/841571/
- footsteps on the rug: "Footsteps on Carpet by justamudkip", CC0 1.0. https://freesound.org/s/853599/
- laptop keys: "Typing on Laptop Keyboard #2 by justamudkip", CC0 1.0. https://freesound.org/s/853602/

# Interface code and fonts (bundled)
- Preact 11: MIT, Jason Miller and contributors. https://preactjs.com
- Vollkorn (variable), Friedrich Althausen: SIL Open Font License 1.1, via @fontsource-variable/vollkorn. https://fontsource.org/fonts/vollkorn
- Commissioner (variable), Kostas Bartsokas: SIL Open Font License 1.1, via @fontsource-variable/commissioner. https://fontsource.org/fonts/commissioner

# Room and light (`app/public/assets/room`, built by `app/tools/room`)
- room.glb and the light maps: from bedroom.glb, cage_table.glb and laptop.glb above, merged, re-unwrapped and lit in Blender (Cycles).
- view.webp (garden outside the window): "Lythwood Terrace" by Greg Zaal, Poly Haven, CC0. https://polyhaven.com/a/lythwood_terrace (cropped, sky keyed out)
- sunlit.webp (where the sun falls in that garden at four hours): worked out from view.webp by tools/room/gardenlight.py, CC0 like its source
- basis/: Basis Universal transcoder from three.js, modified (its glue builds plain closures instead of evaluating text, made by `app/tools/transcoder.mjs`), Binomial LLC, Apache 2.0. https://github.com/BinomialLLC/basis_universal
- Light switch, garden sky, dust: made in code for this game (`app/src/render`).

# The player's hand (`app/public/assets/hand`, built by `app/tools/hand`)
- hand.glb, the hand: "GEO-body_female_realistic" from the Human Base Meshes bundle v1.4.1, Blender Studio and community, CC0. https://download.blender.org/demo/asset-bundles/human-base-meshes/human-base-meshes-bundle-v1.4.1.zip (hand cut out, posed joints and skin weights made for this game)
- hand.glb, the sleeve; skin_c / skin_n / skin_r: made for this game, computed from the shape of the hand.
- knit_c / knit_n: "Knitted Fleece" by colormass and Rico Cilliers, Poly Haven, CC0. https://polyhaven.com/a/knitted_fleece (turned to neutral grey, dyed in game)
- Clicker, grooming brush and treats in the hand: modelled in code for this game (`app/src/player/hand/props.ts`).

# Television (`app/public/assets/tv`, cut by `app/tools/tv/reels.py`)
Every channel is real film, shortened, with captions of the "Rat TV" page added. Three reels (Rat Sports, Nest Cam, Days of Our Litters) are taken from that page as they were; the others are cut again from the same films. Public domain unless said otherwise:
- "Habits and Characteristics of the Rat: the Roof Rat" (T.F. 8-1671), U.S. Army and Public Health Service, 1950. https://collections.nlm.nih.gov/catalog/nlm:nlmuid-9423318-vid
- "Practical Rat Control: Ratproofing", U.S. Army and Public Health Service, 1950. https://collections.nlm.nih.gov/catalog/nlm:nlmuid-9423676-vid
- "Sanitation Techniques in Rat Control" (T.F. 8-1672), U.S. Army and Public Health Service, 1950. https://collections.nlm.nih.gov/catalog/nlm:nlmuid-9301354A-vid
- "The Rat Problem" (M-37.1a), Communicable Disease Center. https://collections.nlm.nih.gov/catalog/nlm:nlmuid-9421645-vid
- "Behavior of Wild Norway Rats", U.S. government, 1957. https://archive.org/details/gov.dod.dimoc.23289
- "Competition and Dominance Hierarchies in Rats" and "Social Problems in Rats", Yale University, O. H. Mowrer, about 1940. https://archive.org/details/competition_and_dominance and https://archive.org/details/social_problems_in_rats
- "Motivation and Reward in Learning", 1948. https://archive.org/details/Motivati1948
- "Testing Animal Intelligence", C. J. Warden and G. M. Gilbert, Columbia University (Prelinger Archives). https://archive.org/details/0371_Testing_Animal_Intelligence_White_Rat_and_Monkey_02_45_35_00
- Harvest Mouse Cam: "Rats des moissons (Micromys minutus)", Maison departementale de l'environnement, Sermamagny, France, 2012, https://archive.org/details/2012-09-12_17-04-00RatsDesMoissonsmicromysMinutus, CC BY 3.0 FR (https://creativecommons.org/licenses/by/3.0/fr/): cut shorter, noise taken down, music added.
- Records, all made before 1926 and public domain in the United States, from archive.org: Kitten on the Keys (Zez Confrey, 1921), Nola (Vincent Lopez, 1922), Funeral March of a Marionette (New Queen's Hall Orchestra, 1919), Danse Macabre (Philadelphia Orchestra, Leopold Stokowski, 1925), William Tell (1914), Aloha Oe (Alma Gluck, 1917), The Blue Danube (1913), The Whistler and His Dog (1905), Liebesfreud (Fritz Kreisler, 1922), The Swan (1923), In a Clock Store (1906).
- Lettering burnt into the films: Oswald, Barlow, Gelasio, SIL Open Font License 1.1.

# Trailer (not part of the game; made with `app/tools/film.mjs` and `app/tools/cut.mjs`)
- music: "Glad To Be Stuck Inside" by HoliznaCC0, from the album "Lo-fi And Chill", CC0 1.0. https://freemusicarchive.org/music/holiznacc0/lo-fi-and-chill/glad-to-be-stuck-insidemp3/ (page checked and saved on 2026-12-25; cut to two minutes on whole bars by `app/tools/trailer/music.py`)
- Everything seen and heard besides is the running game.
