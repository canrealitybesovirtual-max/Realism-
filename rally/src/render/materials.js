// Materials. All are MeshStandardMaterial extended through onBeforeCompile, so they keep
// three's PBR lighting, shadows, fog and IBL; one program per material kind.
//  terrain: 4 scanned layers by splat weight (vertex attribute), rock layer biplanar,
//           two-scale anti-tiling + macro tint, baked occlusion, road-shoulder gravel,
//           wetness (darker, glossier) and snow cover on up-facing ground.
//  road:    scanned gravel / asphalt / mud / snow with wheel ruts, loose-stone berms at the
//           edges, puddles in the ruts when wet, rain ripples.
//  foliage: scanned needle sprays, alpha test (+ alpha to coverage with MSAA), wind sway.
import * as THREE from 'three';
import { set, tex } from './assets.js';
import { BIOMES } from '../gen/world.js';
import { LOOK } from './look.js';

export const U = { uTime: { value: 0 }, uWet: { value: 0 }, uSnow: { value: 0 }, uRain: { value: 0 }, uWind: { value: new THREE.Vector2(1, 0.3) } };

const NOISE = /* glsl */`
float hsh(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hsh(i), hsh(i+vec2(1,0)), f.x), mix(hsh(i+vec2(0,1)), hsh(i+vec2(1,1)), f.x), f.y); }
float fbm2(vec2 p){ return vnoise(p)*.5 + vnoise(p*2.03+7.1)*.3 + vnoise(p*4.1-3.3)*.2; }
// anti-tiling: two scales blended by distance, slight rotation on the large one
vec4 tsample(sampler2D t, vec2 uv, float far){ vec4 a = texture2D(t, uv); vec4 b = texture2D(t, mat2(.8,-.6,.6,.8) * uv * .23 + .37); return mix(a, mix(a, b, .5), far); }
vec3 nsample(sampler2D t, vec2 uv, float far){ return mix(texture2D(t, uv).xyz, texture2D(t, mat2(.8,-.6,.6,.8)*uv*.23+.37).xyz, far*.5) * 2. - 1.; }
`;
function inject(sh, { vert = '', vMain = '', frag = '', fPars = '' }) {
  sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\n' + vert).replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + vMain);
  sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\n' + NOISE + fPars);
  for (const [k, v] of Object.entries(frag)) sh.fragmentShader = sh.fragmentShader.replace(`#include <${k}>`, v);
}

export function terrainMaterial(biome) {
  const B = BIOMES[biome], L = B.ground.map(set), sh = set(biome === 'desert' ? 'rocky_gravel' : 'scan_gravel'), mud = set('brown_mud_02');
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { tD0: { value: L[0].diff }, tN0: { value: L[0].nor }, tD1: { value: L[1].diff }, tN1: { value: L[1].nor },
      tD2: { value: L[2].diff }, tN2: { value: L[2].nor }, tD3: { value: L[3].diff }, tN3: { value: L[3].nor }, tDS: { value: sh.diff }, tNS: { value: sh.nor }, tDM: { value: mud.diff },
      uScale: { value: new THREE.Vector4(1 / 3.2, 1 / 2.4, 1 / 3, 1 / 4) }, uSnowB: { value: B.snow } });
    inject(s, {
      vert: 'attribute vec4 aMat; attribute vec3 aAux; varying vec4 vMat; varying vec3 vAux; varying vec3 vW; varying vec3 vWN;',
      vMain: 'vMat = aMat; vAux = aAux; vW = (modelMatrix * vec4(transformed, 1.)).xyz; vWN = normalize(mat3(modelMatrix) * objectNormal);',
      fPars: `uniform sampler2D tD0,tN0,tD1,tN1,tD2,tN2,tD3,tN3,tDS,tNS,tDM; uniform vec4 uScale; uniform float uWet, uSnow, uSnowB;
        varying vec4 vMat; varying vec3 vAux; varying vec3 vW; varying vec3 vWN;
        vec3 gAlb; vec3 gN; float gRough; float gAO;`,
      frag: {
        map_fragment: `{
          float dist = length(vW - cameraPosition), far = smoothstep(25., 160., dist);
          vec2 p = vW.xz; vec4 w = max(vMat, 0.); w.x += 1e-3;
          // rock: biplanar, follows cliffs instead of stretching
          vec3 an = abs(vWN); vec2 rUV = (an.x > an.z ? vW.zy : vW.xy) * uScale.w;
          vec4 c0 = tsample(tD0, p*uScale.x, far), c1 = tsample(tD1, p*uScale.y, far), c2 = tsample(tD2, p*uScale.z, far);
          vec4 c3 = mix(tsample(tD3, p*uScale.w, far), tsample(tD3, rUV, far), smoothstep(.3,.6, 1.-an.y));
          // height-based blend: brighter (raised) texels win, crisp transitions
          vec4 hgt = vec4(dot(c0.rgb,vec3(.33)), dot(c1.rgb,vec3(.33)), dot(c2.rgb,vec3(.33)), dot(c3.rgb,vec3(.33)));
          vec4 bw = w * (1. + hgt * 1.6); bw = max(bw - (max(max(bw.x,bw.y),max(bw.z,bw.w)) - .35), 0.); bw /= dot(bw, vec4(1.));
          vec3 alb = c0.rgb*bw.x + c1.rgb*bw.y + c2.rgb*bw.z + c3.rgb*bw.w;
          vec3 nT = nsample(tN0, p*uScale.x, far)*bw.x + nsample(tN1, p*uScale.y, far)*bw.y + nsample(tN2, p*uScale.z, far)*bw.z + nsample(tN3, rUV, far)*bw.w;
          // road shoulder and ditch: loose gravel then mud
          float rd = vAux.x + (fbm2(p * .9) - .5) * 1.1; float sh = 1. - smoothstep(.0, 1.4, rd); float dm = smoothstep(.9, 1.6, rd) * (1. - smoothstep(2.6, 4.2, rd));
          vec2 su = p * 1.3; alb = mix(alb, tsample(tDS, su, far).rgb * vec3(.78,.72,.64), sh); nT = mix(nT, nsample(tNS, su, far), sh);
          alb = mix(alb, texture2D(tDM, p*.7).rgb * .85, dm * .6);
          // macro variation (breaks repetition over hundreds of metres)
          float mac = fbm2(p / 90.); alb *= mix(vec3(.82,.86,.8), vec3(1.12,1.06,.96), mac);
          gRough = mix(.92, .75, bw.w) - sh * .05;
          // wetness: porous ground darkens, flat ground gets a water film
          float flatG = smoothstep(.85, .98, vWN.y); float wet = uWet * (.6 + .4 * dm);
          alb *= 1. - wet * .38; gRough = mix(gRough, .18, wet * flatG * (.4 + dm * .6));
          // snow: on ground facing up, thinner on rock
          float snow = clamp(max(uSnow, uSnowB) * smoothstep(.55, .85, vWN.y + (fbm2(p*.25)-.5)*.3) * (1. - bw.w * .6), 0., 1.);
          alb = mix(alb, vec3(.88,.9,.95), snow); gRough = mix(gRough, .55, snow); nT = mix(nT, vec3(0,0,1), snow * .7);
          gAO = vAux.y; gAlb = alb; gN = normalize(vec3(nT.xy * (1. - far*.5), max(nT.z, .2)));
          diffuseColor.rgb = gAlb;
        }`,
        roughnessmap_fragment: 'float roughnessFactor = gRough;',
        normal_fragment_maps: `{ vec3 N = normal; vec3 T = normalize(cross(vec3(0.,0.,1.), N)); vec3 Bt = cross(N, T);
          normal = normalize(T * gN.x + Bt * gN.y + N * gN.z); }`,
        aomap_fragment: 'reflectedLight.indirectDiffuse *= gAO; reflectedLight.indirectSpecular *= gAO; reflectedLight.directDiffuse *= mix(1., gAO, .5);',
      },
    });
  };
  m.customProgramCacheKey = () => 'terrain1';
  return m;
}

// Road texture sets by surface id: [main, alt]
// Scan sets come from the uploaded photogrammetry patches (tools/build_scans.py): metres per tile
// [across, along]; they are mapped in road space (u across, v along) so the tyre tracks of the mud
// scan run with the road.
const ROADSET = { mixed: ['scan_gravel', 'worn_asphalt'], gravel: ['scan_gravel', 'scan_mud'], asphalt: ['worn_asphalt', 'scan_gravel'], mud: ['scan_mud', 'scan_gravel'], snow: ['snow_02', 'snow_02'], sand: ['red_sand', 'rocky_gravel'] };
const ALTID = { mixed: 1, gravel: 2, asphalt: 0, mud: 0, snow: 4, sand: 0 };
const TILE = { scan_gravel: [0.75, 0.75], scan_mud: [1.29, 2.15] };
const tileOf = id => TILE[id] || [2.2, 2.2];
const RELIEF = { scan_gravel: 0.037, scan_mud: 0.126 };   // metres (tools/build_scans.py)
const SURFID = { gravel: 0, asphalt: 1, mud: 2, snow: 3, sand: 5 };
export function roadMaterial(biome, surface = BIOMES[biome].surface) {
  const B = BIOMES[biome], k = surface, ids = ROADSET[k], [a, b] = ids.map(set), sh = set(biome === 'desert' ? 'rocky_gravel' : 'scan_gravel');
  const m = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { tA: { value: a.diff }, tAN: { value: a.nor }, tAR: { value: a.arm }, tB: { value: b.diff }, tBN: { value: b.nor }, tS: { value: sh.diff }, tSN: { value: sh.nor },
      uMain: { value: SURFID[k] ?? 0 }, uAlt: { value: ALTID[k] }, uTA: { value: new THREE.Vector2(...tileOf(ids[0])) }, uPOM: { value: RELIEF[ids[0]] || 0 }, uTB: { value: new THREE.Vector2(...tileOf(ids[1])) }, uAsph: { value: k === 'asphalt' ? 1 : 0 }, uSnowRoad: { value: k === 'snow' ? 1 : 0 } });
    inject(s, {
      vert: 'attribute vec2 aSf; attribute vec2 aRU; varying vec2 vRU; varying vec2 vSf; varying vec3 vW;',
      vMain: 'vRU = aRU; vSf = aSf; vW = (modelMatrix * vec4(transformed, 1.)).xyz;',
      fPars: `uniform sampler2D tA,tAN,tAR,tB,tBN,tS,tSN; uniform vec2 uTA, uTB; uniform float uPOM, uAlt, uMain, uAsph, uSnowRoad, uWet, uRain, uTime;
        varying vec2 vRU; varying vec2 vSf; varying vec3 vW; vec3 gAlb; vec3 gN; float gRough;`,
      frag: {
        map_fragment: `{
          float dist = length(vW - cameraPosition), far = smoothstep(20., 140., dist);
          float u = vRU.x, hw = vSf.y, au = abs(u); vec2 p = vW.xz;
          float alt = 1. - clamp(abs(vSf.x - uAlt) * 2., 0., 1.); float mudD = (1. - clamp(abs(vSf.x - 2.) * 2., 0., 1.)) * (1. - alt);
          vec2 ruv = vec2(u, vRU.y); vec2 tuv = ruv / uTA, tuvB = ruv / uTB;
          // parallax occlusion: march the scanned height field along the view ray (stones stand up,
          // ruts sink). Tangent frame from screen derivatives (road UVs are in metres).
          vec3 dp1 = dFdx(vW), dp2 = dFdy(vW); vec2 du1 = dFdx(ruv), du2 = dFdy(ruv);   // derivatives outside the branch
          if (uPOM > 0. && dist < 30.) {
            vec3 Nw = vec3(0., 1., 0.); vec3 dp2p = cross(dp2, Nw), dp1p = cross(Nw, dp1);
            vec3 Tt = dp2p * du1.x + dp1p * du2.x, Bt = dp2p * du1.y + dp1p * du2.y; float im = inversesqrt(max(dot(Tt,Tt), dot(Bt,Bt)));
            Tt *= im; Bt *= im;
            vec3 Vw = normalize(cameraPosition - vW); vec3 Vt = vec3(dot(Vw, Tt), dot(Vw, Bt), max(dot(Vw, Nw), .15));
            float fade = 1. - smoothstep(18., 30., dist);
            vec2 stepUV = -Vt.xy / Vt.z * uPOM / uTA / 12. * fade; float lay = 1., hT = texture2D(tAR, tuv).b; vec2 t2 = tuv;
            for (int i = 0; i < 12; i++) { if (hT >= lay) break; lay -= 1. / 12.; t2 += stepUV; hT = texture2D(tAR, t2).b; }
            tuv = t2;
          }
          vec4 ca = tsample(tA, tuv, far), cb = tsample(tB, tuvB, far);
          vec3 alb = mix(ca.rgb, cb.rgb, alt) * (1. - mudD * .35); vec3 nT = mix(nsample(tAN, tuv, far), nsample(tBN, tuvB, far), alt);
          float rough = mix(texture2D(tAR, tuv).g, .85, alt);
          // ruts: two compacted wheel lanes, a crown of loose stones between and outside them
          float lane = hw * .38; float r1 = 1. - smoothstep(.18, .5, abs(au - lane) + (fbm2(vec2(vRU.y*.08, u))-.5)*.25);
          float rutD = r1 * (1. - uAsph * .6);
          vec3 earth = vec3(.46,.39,.31) * (.75 + .5 * dot(alb, vec3(.33)));
          if (uAsph < .5) alb = mix(alb * vec3(.86,.83,.8), earth, rutD * .55 * (1. - uSnowRoad));
          rough -= rutD * .08 * (1. - uAsph); nT = mix(nT, vec3(0,0,1), rutD * .5);
          // asphalt: tyre-polished lanes, worn rubber line
          if (uAsph > .5) { alb *= 1. - r1 * .12; rough -= r1 * .12; }
          // snow road: packed white with icy glazed lanes
          if (uSnowRoad > .5) { alb = mix(alb, alb * vec3(.82,.88,.95), r1); rough = mix(rough, .12, r1 * .7 + alt * .8); }
          // loose-stone berms at the edges and the shoulder
          float edgeN = (fbm2(vec2(vRU.y * .35, u * .2)) - .5) * .7; float berm = smoothstep(hw - 1.2, hw - .2, au + edgeN) * (1. - uAsph * .8); float sh = smoothstep(hw - .2, hw + .5, au + edgeN);
          vec2 suv = p * 1.3; vec4 cs = tsample(tS, suv, far) * vec4(.85,.8,.74,1.);
          alb = mix(alb, cs.rgb, max(berm * .7, sh)); nT = mix(nT, nsample(tSN, suv, far), max(berm*.7, sh)); rough = mix(rough, .9, sh);
          // macro tint along the stage
          alb *= mix(.88, 1.08, fbm2(vec2(vRU.y / 60., u * .05)));
          // wet: darker, puddles collect in ruts and dips, rain rings on them
          float pud = smoothstep(.55, .72, fbm2(vec2(vRU.y * .09, u * .35)) + rutD * .25) * uWet * (1. - sh) * (1. - uSnowRoad);
          // wet gravel: water fills the pores (albedo -45 %), a film glazes the compacted lanes (glossy),
          // loose stone on the crown and berms stays rougher; specular AA (look.js) keeps it from sparkling
          alb *= 1. - uWet * .45; rough = mix(rough, mix(.32, .14, rutD), uWet * .8);
          alb = mix(alb, alb * .45, pud); rough = mix(rough, .03, pud);
          vec2 rp = p * 3.; vec2 ri = floor(rp); vec2 rf = fract(rp) - .5; float rt = fract(uTime * .9 + hsh(ri) );
          float ring = uRain * pud * smoothstep(.04, 0., abs(length(rf) - rt * .45)) * (1. - rt);
          nT = mix(nT, vec3(rf * ring * 6., 1.), pud); nT.xy += rf * ring * 3.;
          gAlb = alb; gRough = clamp(rough, .03, 1.); gN = normalize(vec3(nT.xy * (1. - far * .5), max(nT.z, .2)));
          diffuseColor.rgb = gAlb;
        }`,
        roughnessmap_fragment: 'float roughnessFactor = gRough;',
        normal_fragment_maps: `{ vec3 N = normal; vec3 T = normalize(cross(vec3(0.,0.,1.), N)); vec3 Bt = cross(N, T); normal = normalize(T * gN.x + Bt * gN.y + N * gN.z); }`,
      },
    });
  };
  m.customProgramCacheKey = () => 'road1';
  return m;
}

// Wind: sway grows with height (h^2); phase from the instance position so trees differ.
const WIND = /* glsl */`
  vec3 ip = vec3(0.); 
  #ifdef USE_INSTANCING
  ip = instanceMatrix[3].xyz;
  #endif
  float sw = uWindK * transformed.y * transformed.y;
  float ph = uTime * 1.3 + ip.x * .07 + ip.z * .05;
  transformed.xz += uWind * sw * (sin(ph) * .6 + sin(ph * 2.7 + transformed.y) * .25);
`;
export function foliageMaterial(map, { wind = 0.0012, aShade = true, alphaToCoverage = false, color = 0xffffff } = {}) {
  const m = new THREE.MeshStandardMaterial({ map, color, alphaTest: 0.34, side: THREE.DoubleSide, roughness: 0.82, metalness: 0, alphaToCoverage });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uWindK: { value: wind } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWindK; uniform vec2 uWind;' + (aShade ? 'attribute float aShade; varying float vShade;' : ''))
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND + (aShade ? 'vShade = aShade;' : ''));
    if (aShade) s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vShade;')
      .replace('#include <map_fragment>', '#include <map_fragment>\ndiffuseColor.rgb *= mix(.45, 1., vShade);');
    // translucency: sun shining through the needles toward the eye (thin foliage glows when back-lit)
    const d = LOOK.sunDir;
    s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      { vec3 V = normalize(vViewPosition); vec3 L = normalize((viewMatrix * vec4(${d.x.toFixed(4)}, ${d.y.toFixed(4)}, ${d.z.toFixed(4)}, 0.)).xyz);
        float back = pow(max(dot(V, L), 0.), 4.) * .9 + .12;
        reflectedLight.directDiffuse += diffuseColor.rgb * vec3(.9, 1., .55) * back * 1.4 ${aShade ? '* vShade' : ''}; }`);
  };
  m.customProgramCacheKey = () => 'fol' + wind + aShade;
  return m;
}
export function barkMaterial() {
  const b = set('bark');
  const m = new THREE.MeshStandardMaterial({ map: b.diff, normalMap: b.nor, roughnessMap: b.arm, aoMap: null, roughness: 1, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, U, { uWindK: { value: 0.0012 } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime, uWindK; uniform vec2 uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\n' + WIND);
  };
  m.customProgramCacheKey = () => 'bark1';
  return m;
}
export const needles = () => tex('needles', { srgb: true, repeat: false });
