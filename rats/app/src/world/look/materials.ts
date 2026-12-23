import { DataTexture, DoubleSide, FrontSide, HalfFloatType, LinearFilter, MeshPhysicalMaterial, MeshStandardMaterial, RedFormat, RepeatWrapping, SRGBColorSpace, Texture, TextureLoader, UnsignedByteType, Vector2, type IUniform, type WebGLProgramParametersWithUniforms } from 'three';
import type { Housing } from '../../core/types';
import { CAGE } from '../kinds';
import { ROLL_GLSL, type Bedding } from '../bedding';

type Shader = WebGLProgramParametersWithUniforms;
const NOISE = /* glsl */`
float h31(vec3 p){ uvec3 q=uvec3(ivec3(p))*uvec3(1597334673u,3812015801u,2798796415u); return float((q.x^q.y^q.z)*1597334673u)/4294967295.; }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }`;

/** Adds per-vertex roughness, metalness, ambient occlusion and small procedural wear to a standard material. */
function surfaced(m: MeshStandardMaterial, key: string, body: string): void {
  m.vertexColors = true;
  m.onBeforeCompile = (s: Shader) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aSurf; varying vec4 vSurf; varying vec3 vObj;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvSurf=aSurf; vObj=position;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec4 vSurf; varying vec3 vObj;\n${NOISE}`)
      .replace('#include <roughnessmap_fragment>', `float roughnessFactor=vSurf.x; float grit=vn(vObj*220.)*.6+vn(vObj*61.)*.4;\n${body}`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor=vSurf.y;')
      .replace('#include <aomap_fragment>', 'reflectedLight.indirectDiffuse*=vSurf.z; reflectedLight.indirectSpecular*=vSurf.z*vSurf.z;\n#ifdef USE_SHEEN\n sheenSpecularIndirect*=vSurf.z;\n#endif\nreflectedLight.directDiffuse*=mix(.55,1.,vSurf.z);');
  };
  m.customProgramCacheKey = () => key;
}

export interface Materials {
  wood: MeshStandardMaterial; solid: MeshStandardMaterial; fabric: MeshPhysicalMaterial; card: MeshStandardMaterial; soil: MeshStandardMaterial;
  bedding: MeshStandardMaterial; glass: MeshPhysicalMaterial; water: MeshPhysicalMaterial; wire: MeshStandardMaterial;
  /** Live inputs: contact shade map, dug field, soiling, viewport size. */
  u: { uDug: IUniform<DataTexture>; uShade: IUniform<DataTexture>; uSoil: IUniform<number>; uRes: IUniform<number> };
  setBedding(kind: Litter): Promise<void>;
}

type Litter = Exclude<Housing['bedding'], 'none'>;
const NAMES = ['wood_c', 'wood_n', 'fleece_c', 'fleece_n', 'card_c', 'card_n', 'soil_c', 'soil_n'] as const;
export type Textures = Record<(typeof NAMES)[number], Texture> & { /** Colour and normal tile of a bedding kind, fetched when first needed. */ litter(kind: Litter): Promise<readonly [Texture, Texture]> };
/** Metres one texture tile covers. */
const TILE = { wood: 0.42, fleece: 0.2, card: 0.3, soil: 0.2, bedding: 0.24 };

export async function loadTextures(base: string): Promise<Textures> {
  const l = new TextureLoader(), out = {} as Textures, litter = new Map<Litter, Promise<readonly [Texture, Texture]>>(), get = async (n: string, size: number): Promise<Texture> => {
    const t = await l.loadAsync(`${base}${n}.webp`); t.wrapS = t.wrapT = RepeatWrapping; t.anisotropy = 8; if (n.endsWith('_c')) t.colorSpace = SRGBColorSpace; t.repeat.setScalar(1 / size); return t;
  };
  await Promise.all(NAMES.map(async n => { out[n] = await get(n, TILE[n.split('_')[0] as keyof typeof TILE]); }));
  out.litter = kind => { let p = litter.get(kind); if (!p) litter.set(kind, (p = Promise.all([get(`${kind}_c`, TILE.bedding), get(`${kind}_nh`, TILE.bedding)]))); return p; };
  return out;
}
/** Flat stand-ins so the world can be built without a browser (tests). */
export function blankTextures(): Textures {
  const out = {} as Textures, flat = (r: number, g: number, b: number): DataTexture => { const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1); t.needsUpdate = true; return t; }, pair = [flat(200, 195, 185), flat(128, 128, 128)] as const;
  for (const n of NAMES) out[n] = n.endsWith('_c') ? flat(150, 140, 125) : flat(128, 128, 255);
  out.litter = () => Promise.resolve(pair); return out;
}

export const SHADE = { nx: 60, nz: 100 };

export function makeMaterials(t: Textures, bedding: Bedding): Materials {
  const dug = new DataTexture(new Uint16Array(bedding.nx * bedding.nz), bedding.nx, bedding.nz, RedFormat, HalfFloatType); dug.minFilter = dug.magFilter = LinearFilter; dug.needsUpdate = true;
  const shade = new DataTexture(new Uint8Array(SHADE.nx * SHADE.nz).fill(255), SHADE.nx, SHADE.nz, RedFormat, UnsignedByteType); shade.minFilter = shade.magFilter = LinearFilter; shade.unpackAlignment = 1; shade.needsUpdate = true;
  const u: Materials['u'] = { uDug: { value: dug }, uShade: { value: shade }, uSoil: { value: 0 }, uRes: { value: 720 } };

  const wood = new MeshStandardMaterial({ map: t.wood_c, normalMap: t.wood_n, normalScale: new Vector2(0.7, 0.7) });
  // Oiled birch ply: a satin sheen that follows the grain, darker glue lines on cut edges (extra = 1), handled corners slightly polished.
  surfaced(wood, 'rat-wood', `
    float g0=dot(diffuseColor.rgb,vec3(.33)); roughnessFactor+=(.42-g0)*.35+(grit-.5)*.12;
    if(vSurf.w>.5){ float ply=abs(fract(vMapUv.y*${(TILE.wood / 0.0028).toFixed(1)})-.5)*2.; diffuseColor.rgb*=mix(.62,1.02,smoothstep(.12,.5,ply)); roughnessFactor+=.12; }
    diffuseColor.rgb*=.94+.12*vn(vObj*vec3(9.));`);

  const solid = new MeshStandardMaterial();
  // Glaze, plastic and steel: faint unevenness everywhere; extra = iron speckles of stoneware.
  surfaced(solid, 'rat-solid', `
    roughnessFactor*=1.+(grit-.5)*mix(.28,.1,vSurf.y);
    if(vSurf.w>0.){ vec3 q=vObj*620.; vec3 c=floor(q); float r=h31(c); float s=step(1.-.06*vSurf.w,r)*smoothstep(.52,.2,length(fract(q)-.5)*(1.6-r*.9)); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.09,.06,.045),s*.85); float blot=vn(vObj*240.); diffuseColor.rgb*=1.-.05*vSurf.w*smoothstep(.55,.9,blot); }`);

  const fabric = new MeshPhysicalMaterial({ map: t.fleece_c, normalMap: t.fleece_n, normalScale: new Vector2(1.1, 1.1), side: DoubleSide, sheen: 0.55, sheenRoughness: 0.55 });
  fabric.sheenColor.setRGB(0.55, 0.53, 0.5);
  surfaced(fabric, 'rat-fleece', 'diffuseColor.rgb*=.9+.2*vn(vObj*95.); roughnessFactor=min(1.,vSurf.x+.05*grit);');

  const card = new MeshStandardMaterial({ map: t.card_c, normalMap: t.card_n, normalScale: new Vector2(0.5, 0.5), side: DoubleSide });
  surfaced(card, 'rat-card', `
    // Recycled board: short fibres and flecks; extra = the spiral seam.
    float fib=vn(vec3(vMapUv.x*210.,vMapUv.y*700.,1.)), fl=vn(vec3(vMapUv*430.,4.)); diffuseColor.rgb*=.86+.2*fib; diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*.55,smoothstep(.83,.92,fl)*.6); diffuseColor.rgb*=1.-.4*vSurf.w;`);

  const soil = new MeshStandardMaterial({ map: t.soil_c, normalMap: t.soil_n, normalScale: new Vector2(1.6, 1.6) });
  surfaced(soil, 'rat-soil', 'roughnessFactor=.95;');

  const bed = new MeshStandardMaterial({ map: t.wood_c, normalMap: t.wood_n, roughness: 0.95, vertexColors: true });
  bed.onBeforeCompile = (s: Shader) => {
    s.uniforms.uDug = u.uDug; s.uniforms.uShade = u.uShade; s.uniforms.uSoil = u.uSoil;
    const C = CAGE, W = `vec2(${(1 / (C.x1 - C.x0)).toFixed(5)},${(1 / (C.z1 - C.z0)).toFixed(5)})`, O = `vec2(${C.x0.toFixed(4)},${C.z0.toFixed(4)})`;
    // aBed: anchor x,z of a loose piece (or the vertex itself), kind (0 surface, 1 loose piece, 2 dropping), soiling at which it shows.
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 aBed; uniform sampler2D uDug; uniform float uSoil; varying vec2 vCage; varying float vKind; varying vec3 vObj; varying float vWall;
      ${ROLL_GLSL}
      float dugAt(vec2 p){ vec2 q=(p-${O})*${W}; vec2 n=vec2(${bedding.nx}.,${bedding.nz}.); return texture2D(uDug,(q*(n-1.)+.5)/n).r; }
      float bedAt(vec2 p){ return roll(p)+dugAt(p); }`)
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>
        if(aBed.z<.5){ float e=.012; vec2 a=aBed.xy; float gx=(bedAt(a+vec2(e,0.))-bedAt(a-vec2(e,0.)))/(2.*e), gz=(bedAt(a+vec2(0.,e))-bedAt(a-vec2(0.,e)))/(2.*e); objectNormal=normalize(objectNormal+vec3(-gx,0.,-gz)); }`)
      .replace('#include <begin_vertex>', `vec3 transformed=position; vKind=aBed.z; vCage=(aBed.xy-${O})*${W}; vObj=position;
        vWall=min(min(aBed.x-(${C.x0.toFixed(4)}),${C.x1.toFixed(4)}-aBed.x),min(aBed.y-(${C.z0.toFixed(4)}),${C.z1.toFixed(4)}-aBed.y));
        if(aBed.z>1.5) transformed=mix(vec3(aBed.x,0.,aBed.y),position,smoothstep(aBed.w,aBed.w+.06,uSoil));
        transformed.y+=bedAt(aBed.xy);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform sampler2D uShade; uniform float uSoil; varying vec2 vCage; varying float vKind; varying vec3 vObj; varying float vWall; float bedAO;\n${NOISE}
      // Two offset samples blended by soft noise hide the 24 cm repeat.
      vec2 uvB(vec2 p){ return vec2(p.y,-p.x)*.93+vec2(.37,.71); } float pick(vec3 o){ return smoothstep(.36,.64,vn(vec3(o.xz*13.,3.))); }`)
      .replace('#include <map_fragment>', `float mixB=pick(vObj); float patchy=vn(vec3(vObj.xz*7.,1.));
        vec3 tx=vKind<.5?mix(texture2D(map,vMapUv).rgb,texture2D(map,uvB(vMapUv)).rgb,mixB):vec3(vKind>1.5?1.:.76+.26*vn(vObj*1500.)+.18*vn(vObj*330.));
        diffuseColor.rgb*=tx;
        // Rats choose corners: soiling spreads from there and darkens the crumbs it wets.
        float corner=smoothstep(.62,.12,length((min(vCage,1.-vCage))*vec2(1.,1.65)/.42));
        float wet=vKind>1.5?0.:smoothstep(.0,.35,uSoil*(.35+corner*1.1)+(vn(vec3(vObj.xz*19.,2.))-.75)*.55); wet*=min(1.,uSoil*2.2);
        diffuseColor.rgb*=mix(vec3(1.),vec3(.60,.49,.31),wet); diffuseColor.rgb*=mix(1.,.93,uSoil*patchy);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.96,.62,wet); if(vKind>1.5) roughnessFactor=.7;')
      .replace('#include <normal_fragment_maps>', `if(vKind<.5){ vec2 na=texture2D(normalMap,vNormalMapUv).rg*2.-1., nb=texture2D(normalMap,uvB(vNormalMapUv)).rg*2.-1.; nb=vec2(-nb.y,nb.x); vec2 q=mix(na,nb,mixB)*1.1; normal=normalize(tbn*vec3(q,1.)); }`)
      .replace('#include <aomap_fragment>', 'bedAO=texture2D(uShade,vCage).r*mix(.62,1.,smoothstep(0.,.03,vWall)); reflectedLight.indirectDiffuse*=bedAO; reflectedLight.indirectSpecular*=bedAO; reflectedLight.directDiffuse*=mix(.6,1.,bedAO);');
  };
  bed.customProgramCacheKey = () => 'rat-bedding';

  // Glass and water: no transmission pass (it would redraw the whole room); reflections grow toward the edges as in real glass.
  const clear = (m: MeshPhysicalMaterial, key: string, face: number, edge: number): void => {
    m.onBeforeCompile = (s: Shader) => { s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `float fz=pow(1.-abs(dot(normalize(normal),normalize(vViewPosition))),2.6); float glint=max(max(reflectedLight.directSpecular.r,reflectedLight.indirectSpecular.r),0.); diffuseColor.a=clamp(mix(${face.toFixed(2)},${edge.toFixed(2)},fz)+glint*.55,0.,1.);\n#include <opaque_fragment>`); };
    m.customProgramCacheKey = () => key;
  };
  const glass = new MeshPhysicalMaterial({ color: 0xe9f1ee, roughness: 0.04, metalness: 0, ior: 1.5, transparent: true, depthWrite: false, side: DoubleSide }); clear(glass, 'rat-glass', 0.07, 0.7);
  const water = new MeshPhysicalMaterial({ color: 0x9fc0c6, roughness: 0.03, metalness: 0, ior: 1.33, transparent: true, depthWrite: false, side: FrontSide }); clear(water, 'rat-water', 0.24, 0.72);

  const wire = new MeshStandardMaterial({ color: 0xb4b7ba, metalness: 1, roughness: 0.34, transparent: true });
  // A bar never gets thinner than about a pixel: past that distance it stays one pixel wide and fades instead, so the cage does not shimmer.
  wire.onBeforeCompile = (s: Shader) => {
    s.uniforms.uRes = u.uRes;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uRes; varying float vCover; varying float vAlong;')
      .replace('#include <begin_vertex>', `vec3 transformed=position; vCover=1.; vAlong=position.y*length(instanceMatrix[1].xyz);
        { vec4 c=modelViewMatrix*(instanceMatrix*vec4(0.,position.y,0.,1.)); float w=projectionMatrix[2][3]<-.5?-c.z:1.; float px=2.*max(w,.01)/(projectionMatrix[1][1]*uRes); float r=length(instanceMatrix[0].xyz), k=max(1.,.62*px/r); transformed.xz*=k; vCover=1./k; }`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying float vCover; varying float vAlong;\n${NOISE}`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=roughness*(.8+.45*vn(vec3(vAlong*300.,1.,2.))); diffuseColor.a*=vCover;');
  };
  wire.customProgramCacheKey = () => 'rat-wire';

  let litter: Litter | null = null;
  return {
    wood, solid, fabric, card, soil, bedding: bed, glass, water, wire, u,
    async setBedding(kind) { litter = kind; const [c, n] = await t.litter(kind); if (litter === kind) { bed.map = c; bed.normalMap = n; } },
  };
}
