import {
  DataTexture,
  DoubleSide,
  FrontSide,
  HalfFloatType,
  LinearFilter,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  RedFormat,
  UnsignedByteType,
  Vector2,
  type Texture,
} from 'three';
import type { Bedding } from '../bedding';
import { NOISE, SHADE, type Live, type Shader } from './glsl';
import { fluffShader, litterShader } from './litter';
import { CARD_STRIP, FINE_TILE, TILE, type Litter, type Textures } from './textures';

/** Close-up relief of a surface: its tile, how strongly it tilts the light and how much it darkens pores and gaps. */
interface Fine {
  map: Texture;
  /** Repeats against the main texture. */
  times: number;
  bump: number;
  tone: number;
}

/**
 * Adds per-vertex roughness, metalness, ambient occlusion and small procedural wear to a standard material.
 * `body` may change diffuseColor and roughnessFactor; with FINE defined, `fineT` holds the relief there (0.5 = level).
 */
function surfaced(m: MeshStandardMaterial, key: string, body: string, fine?: Fine, after = ''): void {
  m.vertexColors = true;
  if (fine) m.defines = { ...m.defines, FINE: '' };
  m.onBeforeCompile = (s: Shader) => {
    if (fine) s.uniforms.uFine = { value: fine.map };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aSurf; varying vec4 vSurf; varying vec3 vObj;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf=aSurf; vObj=position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vSurf; varying vec3 vObj; uniform sampler2D uFine;\n${NOISE}`)
      .replace(
        '#include <roughnessmap_fragment>',
        `float roughnessFactor=vSurf.x;
        float grit=vn(vObj*220.)*.6+vn(vObj*61.)*.4;
        vec3 fineT=vec3(.5);
        #ifdef FINE
          fineT=texture2D(uFine,vMapUv*${(fine?.times ?? 1).toFixed(3)}).rgb;
          diffuseColor.rgb*=1.+(fineT.b-.5)*${(fine?.tone ?? 0).toFixed(3)};
        #endif
        ${body}`,
      )
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.y;')
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        #ifdef FINE
          normal=normalize(normal+tbn*vec3((fineT.rg*2.-1.)*${(fine?.bump ?? 0).toFixed(3)},0.));
        #endif
        ${after}`,
      )
      .replace(
        '#include <aomap_fragment>',
        `reflectedLight.indirectDiffuse*=vSurf.z;
        reflectedLight.indirectSpecular*=vSurf.z*vSurf.z;
        #ifdef USE_SHEEN
          sheenSpecularIndirect*=vSurf.z;
        #endif
        reflectedLight.directDiffuse*=mix(.55,1.,vSurf.z);`,
      );
  };
  m.customProgramCacheKey = () => key;
}

export interface Materials {
  wood: MeshStandardMaterial;
  solid: MeshStandardMaterial;
  fabric: MeshPhysicalMaterial;
  card: MeshStandardMaterial;
  soil: MeshStandardMaterial;
  bedding: MeshStandardMaterial;
  /** Loose lumps of paper bedding. */
  fluff: MeshStandardMaterial;
  glass: MeshPhysicalMaterial;
  water: MeshPhysicalMaterial;
  wire: MeshStandardMaterial;
  /** Live inputs: contact shade map, dug field, soiling, viewport size. */
  u: Live;
  setBedding(kind: Litter): Promise<void>;
  /** The kind whose pictures are in place. */
  laid(): Litter | null;
  /** Close-up relief on or off (weak devices do without). */
  setFine(on: boolean): void;
}

export function makeMaterials(t: Textures, bedding: Bedding): Materials {
  const dug = new DataTexture(new Uint16Array(bedding.nx * bedding.nz), bedding.nx, bedding.nz, RedFormat, HalfFloatType);
  dug.minFilter = dug.magFilter = LinearFilter;
  dug.needsUpdate = true;
  const shade = new DataTexture(new Uint8Array(SHADE.nx * SHADE.nz).fill(255), SHADE.nx, SHADE.nz, RedFormat, UnsignedByteType);
  shade.minFilter = shade.magFilter = LinearFilter;
  shade.unpackAlignment = 1;
  shade.needsUpdate = true;
  const u: Live = { uDug: { value: dug }, uShade: { value: shade }, uSoil: { value: 0 }, uRes: { value: 720 }, uLevel: { value: 0 }, uReach: { value: 0 } };

  const fine = (map: Texture, kind: keyof typeof FINE_TILE, bump: number, tone: number): Fine => ({
    map,
    times: TILE[kind] / FINE_TILE[kind],
    bump,
    tone,
  });

  // Oiled birch ply. Cut edges (extra = 1) show the plies: long grain pale, end grain brown and open, a thin line of glue between.
  const wood = new MeshStandardMaterial({ map: t.wood_c, normalMap: t.wood_n, normalScale: new Vector2(0.55, 0.55) });
  surfaced(
    wood,
    'rat-wood',
    `float g0=dot(diffuseColor.rgb,vec3(.33));
    roughnessFactor+=(.42-g0)*.3+(grit-.5)*.1-(fineT.b-.5)*.35;
    if(vSurf.w>.5){
      float q=vMapUv.y*${(TILE.wood / 0.0027).toFixed(1)}, soft=clamp(fwidth(q),.02,.6), k=abs(fract(q)-.5);
      float across=smoothstep(.25-soft,.25+soft,k), glue=1.-smoothstep(.0,.035+soft,abs(k-.25));
      float open=mix(vn(vec3(vMapUv.x*2600.,vMapUv.y*1500.,2.)),.5,min(1.,soft*2.));
      diffuseColor.rgb*=mix(vec3(1.03),vec3(.74,.67,.58)*(.8+.4*open),across);
      diffuseColor.rgb*=1.-.42*glue*(1.-min(1.,soft*1.4));
      roughnessFactor+=.1+.1*across;
    }
    diffuseColor.rgb*=.95+.1*vn(vObj*9.);`,
    fine(t.wood_d, 'wood', 0.38, 0.55),
  );

  // Glaze, plastic and steel: faint unevenness everywhere; extra = iron speckles of stoneware.
  const solid = new MeshStandardMaterial();
  surfaced(
    solid,
    'rat-solid',
    `roughnessFactor*=1.+(grit-.5)*mix(.28,.12,vSurf.y);
    if(vSurf.w>0.){
      vec3 q=vObj*780., c=floor(q);
      float r=h31(c), near=1.-smoothstep(.35,1.1,length(fwidth(q)));
      vec3 at=vec3(h31(c+17.),h31(c+31.),h31(c+47.))*.5-.25;
      float size=.1+.24*h31(c+5.), spot=step(1.-.045*vSurf.w,r)*smoothstep(size,size*.55,length(fract(q)-.5-at));
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.10,.065,.045),spot*.8*mix(.35,1.,near));
      diffuseColor.rgb*=1.-.07*vSurf.w*smoothstep(.45,.9,vn(vObj*160.));
    }`,
  );

  // Brushed fleece. extra = how frayed the outline is: rims and hems lose a few pixels between their fibres.
  const fabric = new MeshPhysicalMaterial({
    map: t.fleece_c,
    normalMap: t.fleece_n,
    normalScale: new Vector2(0.8, 0.8),
    side: DoubleSide,
    sheen: 0.6,
    sheenRoughness: 0.5,
  });
  fabric.sheenColor.setRGB(0.55, 0.53, 0.5);
  surfaced(
    fabric,
    'rat-fleece',
    'diffuseColor.rgb*=.92+.16*vn(vObj*95.); roughnessFactor=min(1.,vSurf.x+.05*grit);',
    fine(t.fleece_d, 'fleece', 0.75, 0.55),
    `#ifdef FINE
      if(vSurf.w>0.&&abs(dot(normalize(vNormal),normalize(vViewPosition)))<vSurf.w*.42*(1.1-fineT.b*1.3)) discard;
    #endif`,
  );

  // Kraft board wound from three strips: extra = 1 shows the seams where they meet (V runs across the strips, one strip per unit of STRIP).
  const card = new MeshStandardMaterial({ map: t.card_c, normalMap: t.card_n, normalScale: new Vector2(0.6, 0.6), side: DoubleSide });
  surfaced(
    card,
    'rat-card',
    `diffuseColor.rgb*=.93+.14*vn(vObj*42.);
    if(vSurf.w>.01){
      float w=vMapUv.y*${(TILE.card / CARD_STRIP).toFixed(4)}, d=(fract(w+.5)-.5)*${(CARD_STRIP * 1000).toFixed(2)};
      diffuseColor.rgb*=1.+.05*(h31(vec3(floor(w)+40.,3.,1.))-.5);
      // d is millimetres from the seam: a shadowed step on one side, a pale worn lip on the other.
      diffuseColor.rgb*=1.-vSurf.w*.5*exp(-d*d*9.)*step(0.,d+.12);
      diffuseColor.rgb*=1.+vSurf.w*.16*exp(-(d+.5)*(d+.5)*5.);
    }`,
    fine(t.card_d, 'card', 0.42, 0.42),
  );

  const soil = new MeshStandardMaterial({ map: t.soil_c, normalMap: t.soil_n, normalScale: new Vector2(1.6, 1.6) });
  surfaced(soil, 'rat-soil', 'roughnessFactor=.95;');

  const bed = new MeshStandardMaterial({ map: t.wood_c, normalMap: t.wood_n, roughness: 0.95, vertexColors: true, side: DoubleSide });
  bed.defines = { ...bed.defines, FINE: '' };
  bed.onBeforeCompile = litterShader(u, t.card_d, bedding);
  bed.customProgramCacheKey = () => 'rat-bedding';

  const form = { value: t.card_c };
  const shape = { value: t.card_n };
  const fluff = new MeshStandardMaterial({ roughness: 0.95, alphaToCoverage: true });
  fluff.onBeforeCompile = fluffShader(u, form, shape, t.card_d, bedding);
  fluff.customProgramCacheKey = () => 'rat-fluff';

  // Glass and water: no transmission pass (it would redraw the whole room). Both bend the room's own picture the way a round bottle does:
  // thin glass only near its edges, where it is seen through its length, water everywhere, as a full bottle is one thick lens.
  const clear = (m: MeshPhysicalMaterial, key: string, look: string): void => {
    m.onBeforeCompile = (s: Shader) => {
      if (m.name === 'water') {
        s.vertexShader = s.vertexShader
          .replace('#include <common>', '#include <common>\nattribute float aLine; varying float vLine;')
          .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLine=aLine;');
      }
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying float vLine;
          // Where a ray that meets an upright cylinder at world normal n goes on to, \`ior\` times as dense as the air.
          vec3 beyond(vec3 ray, vec3 n, float ior){
            vec2 h=normalize(ray.xz+1e-5), k=normalize(n.xz+1e-5);
            float s=clamp(h.x*k.y-h.y*k.x,-1.,1.), d=2.*(asin(s/ior)-asin(s));
            return vec3(mat2(cos(d),sin(d),-sin(d),cos(d))*h*length(ray.xz),ray.y).xzy;
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 toEye=normalize(vViewPosition), n=normalize(normal);
            float face=abs(dot(n,toEye)), rim=pow(1.-face,2.6);
            vec3 ray=inverseTransformDirection(-toEye,viewMatrix), out_=inverseTransformDirection(n,viewMatrix);
            if(dot(ray,out_)>0.) out_=-out_;
            // How bright white paper would be at this spot.
            float here=dot(reflectedLight.indirectDiffuse+.5*reflectedLight.directDiffuse,vec3(.33))/max(.05,dot(diffuseColor.rgb,vec3(.33)))+1e-4;
            // A window mirrored in a curved wall is a thin streak; its colours run together.
            vec3 shine=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
            shine=min(mix(shine,vec3(dot(shine,vec3(.3,.6,.1))),.75),vec3(5.*here));
            ${look}
          }
          #include <opaque_fragment>`,
        );
      if (m.name !== 'water') s.fragmentShader = s.fragmentShader.replace('varying float vLine;', '');
    };
    m.customProgramCacheKey = () => key;
  };
  const room = (ray: string, blur: number): string => `
            vec3 seen=vec3(.5);
            #if defined(USE_ENVMAP)&&defined(ENVMAP_TYPE_CUBE_UV)
              seen=textureCubeUV(envMap,envMapRotation*(${ray}),${blur.toFixed(2)}).rgb*envMapIntensity;
              // Panes and lamps come through as pale shapes, never much brighter than a white thing would be here.
              seen*=1.5/(1.+dot(seen,vec3(.33))/(1.2*here));
            #endif`;
  const glass = new MeshPhysicalMaterial({
    name: 'glass',
    forceSinglePass: true, // two passes would have three look the program up again on every draw
    color: 0xe9f1ee,
    roughness: 0.04,
    metalness: 0,
    ior: 1.5,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
  });
  clear(
    glass,
    'rat-glass',
    `${room('beyond(ray,out_,1.35)', 0.12)}
            outgoingLight=mix(vec3(.9,.95,.93)*here,seen*vec3(.74,.84,.80),smoothstep(.05,.5,rim))*(.25+.75*smoothstep(.02,.3,rim))+shine;
            diffuseColor.a=clamp(.03+.8*rim+dot(shine,vec3(.33))*.8,0.,1.);`,
  );
  const water = new MeshPhysicalMaterial({
    name: 'water',
    color: 0x9fc0c6,
    roughness: 0.03,
    metalness: 0,
    ior: 1.33,
    transparent: true,
    depthWrite: false,
    side: FrontSide,
  });
  clear(
    water,
    'rat-water',
    `${room('beyond(ray,out_,1.33)', 0.06)}
            // The wall shows the room through the lens; the surface above it is a tilted mirror with a bright rim.
            float wall=1.-smoothstep(.2,.5,abs(out_.y));
            outgoingLight=mix(vec3(.62,.72,.75)*seen,seen*mix(vec3(.84,.93,.95),vec3(.42,.53,.57),rim),wall)+shine*.7;
            outgoingLight+=vLine*(.35*seen+.1*here);
            diffuseColor.a=clamp(mix(.4+.4*rim,.86,wall)+vLine*.3,0.,1.);`,
  );

  const wire = new MeshStandardMaterial({ name: 'wire', color: 0xb4b7ba, metalness: 1, roughness: 0.34, transparent: true });
  // A bar never gets thinner than about a pixel: past that distance it stays one pixel wide and fades instead, so the cage does not shimmer.
  // Where bars would lie closer than three pixels, some of them hand their share over to the others (see `rank` in cage.ts).
  wire.onBeforeCompile = (s: Shader) => {
    s.uniforms.uRes = u.uRes;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 aRank; uniform float uRes; varying float vCover; varying float vAlong;')
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed=position; vCover=1.; vAlong=position.y*length(instanceMatrix[1].xyz);
        {
          vec4 c=modelViewMatrix*(instanceMatrix*vec4(0.,position.y,0.,1.));
          float w=projectionMatrix[2][3]<-.5?-c.z:1., px=2.*max(w,.01)/(projectionMatrix[1][1]*uRes);
          float r=length(instanceMatrix[0].xyz), k=max(1.,.62*px/r);
          transformed.xz*=k; vCover=1./k;
          vec3 side=mat3(modelViewMatrix)*aRank.xyz;
          float crowd=max(0.,log2(3.*px/(.0126*max(.08,length(cross(side,normalize(c.xyz)))))));
          // The frame is what the eye makes out first: it keeps more of its weight than its width alone would give it.
          if(aRank.w>8.) vCover=max(vCover,mix(vCover,.62,min(1.,crowd)));
          else vCover=min(.9,vCover*exp2(min(crowd,3.)))*clamp(aRank.w+1.-crowd,0.,1.);
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying float vCover; varying float vAlong;\n${NOISE}`)
      .replace(
        '#include <roughnessmap_fragment>',
        'float roughnessFactor=roughness*(.8+.45*vn(vec3(vAlong*300.,1.,2.))); diffuseColor.a*=vCover;',
      );
  };
  wire.customProgramCacheKey = () => 'rat-wire';

  let litter: Litter | null = null;
  let laid: Litter | null = null;
  return {
    wood,
    solid,
    fabric,
    card,
    soil,
    bedding: bed,
    fluff,
    glass,
    water,
    wire,
    u,
    setFine(on) {
      for (const m of [wood, fabric, card, bed]) {
        if ((m.defines!.FINE === '') === on) continue;
        if (on) m.defines!.FINE = '';
        else delete m.defines!.FINE;
        m.needsUpdate = true;
      }
    },
    async setBedding(kind) {
      litter = kind;
      const [[c, n], lumps] = await Promise.all([t.litter(kind), kind === 'paper' ? t.lumps() : null]);
      if (litter !== kind) return;
      bed.map = c;
      bed.normalMap = n;
      if (lumps) [form.value, shape.value] = lumps;
      laid = kind;
    },
    laid: () => laid,
  };
}
