import type { IUniform, Texture } from 'three';
import { CAGE } from '../kinds';
import { BED_CELL, type Bedding } from '../bedding';
import { NOISE, type Live, type Shader } from './glsl';
import { TILE } from './textures';

/** What the parts of the bedding mesh are, in aBed.z. */
export const BED = { surface: 0, loose: 1, spilt: 1.25, dropping: 2 } as const;
/** How deep the gaps between the pieces look, metres. */
const DEPTH = 0.015;
/** The surface lies this much lower where loose lumps cover it, so that a paw stands level with their tops. */
const SINK = 0.0022;
/** Lumps are thinned out over the last part of their reach, so that no line shows where they end: the last stands this much nearer than the first. */
export const THIN = 1.6;
/** The maps of the baked lumps (bake_fluff.py): how far from the crown they reach, the part of a cell they fill, the distance alpha 1 means. */
const FORM = { reach: (125 / 180) * Math.PI, fill: 0.92, far: 1.8 } as const;

const C = CAGE;
const SCALE = `vec2(${(1 / (C.x1 - C.x0)).toFixed(5)},${(1 / (C.z1 - C.z0)).toFixed(5)})`;
const ORIGIN = `vec2(${C.x0.toFixed(4)},${C.z0.toFixed(4)})`;

/** Height of the bedding over its level: the same field the rats walk on, read between its points as they do. */
const field = (f: Bedding): string => `
uniform sampler2D uDug; uniform float uReach;
float bedAt(vec2 p){
  vec2 q=(p-${ORIGIN})*${SCALE}, n=vec2(${f.nx}.,${f.nz}.);
  return texture2D(uDug,(q*(n-1.)+.5)/n).r;
}
/** How deep p lies between the heaps round it: hollows get less of the light, crests a little more. */
float hollow(vec2 p){
  vec2 e=vec2(.03,0.);
  float d=.25*(bedAt(p+e)+bedAt(p-e)+bedAt(p+e.yx)+bedAt(p-e.yx))-bedAt(p);
  return clamp(1.-d*36.,.64,1.1);
}
/** Is the lump whose turn to go is given (0..1) still there at p, and how much of the surface do they cover? */
float stands(vec3 p, float turn){ return smoothstep(uReach,uReach*.88,-(viewMatrix*vec4(p,1.)).z*(1.+${THIN.toFixed(1)}*turn)); }
float covered(vec3 p){ return clamp((uReach/max(.01,-(viewMatrix*vec4(p,1.)).z)-1.)/${THIN.toFixed(1)},0.,1.); }`;
/** Rats choose corners: soiling spreads from there and darkens what it wets. */
const SOILED = `
float soiled(vec2 cage, vec2 at){
  float corner=smoothstep(.62,.12,length((min(cage,1.-cage))*vec2(1.,1.65)/.42));
  return smoothstep(.0,.35,uSoil*(.35+corner*1.1)+(vn(at*19.,2.)-.75)*.55)*min(1.,uSoil*2.2);
}
vec3 stain(vec3 c, vec2 at, float wet){
  return c*mix(vec3(1.),vec3(.60,.49,.31),wet)*mix(1.,.93,uSoil*vn(at*7.,1.));
}`;

/** The bedding's own shading: a dug height field, pieces with real depth between them, soiling and droppings. */
export function litterShader(u: Live, pulp: Texture, heights: Bedding): (s: Shader) => void {
  return s => {
    s.uniforms.uDug = u.uDug;
    s.uniforms.uReach = u.uReach;
    s.uniforms.uShade = u.uShade;
    s.uniforms.uSoil = u.uSoil;
    s.uniforms.uFine = { value: pulp };
    // aBed: anchor x,z of a loose piece (or the vertex itself), kind (see BED), soiling at which a dropping shows (surface: 1 on the lip of the tray).
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aBed; uniform sampler2D uShade; uniform float uSoil;
        varying vec2 vCage; varying float vKind; varying vec3 vObj; varying vec3 vAt; varying float vWall; varying float vOpen; varying float vLip;
        ${field(heights)}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        if(aBed.z<.5){
          vec2 a=aBed.xy, e=vec2(${BED_CELL.x.toFixed(5)},0.);
          float gx=bedAt(a+e)-bedAt(a-e), gz=bedAt(a+e.yx)-bedAt(a-e.yx);
          // The side of the pile over the lip of the tray is no wall but loose stuff slipping off: it faces up as much as out.
          objectNormal=normalize(objectNormal+vec3(-gx,0.,-gz)/(2.*e.x)+vec3(0.,1.-abs(objectNormal.y),0.));
        }`,
      )
      .replace(
        '#include <begin_vertex>',
        `vec3 transformed=position;
        vKind=aBed.z; vCage=(aBed.xy-${ORIGIN})*${SCALE}; vObj=position;
        vWall=min(min(aBed.x-(${C.x0.toFixed(4)}),${C.x1.toFixed(4)}-aBed.x),min(aBed.y-(${C.z0.toFixed(4)}),${C.z1.toFixed(4)}-aBed.y));
        if(aBed.z>1.5) transformed=mix(vec3(aBed.x,0.,aBed.y),position,smoothstep(aBed.w,aBed.w+.06,uSoil));
        // A loose piece under something heavy is pressed flat, so none sticks up through a tunnel's floor.
        if(aBed.z>.5&&aBed.z<1.1) transformed=mix(vec3(aBed.x,${C.y.toFixed(4)},aBed.y),transformed,smoothstep(.25,.32,texture2D(uShade,vCage).r));
        if(abs(aBed.z-1.25)>.1&&(aBed.z>.5||aBed.w<.5)) transformed.y+=bedAt(aBed.xy);
        if(aBed.z<.5) transformed.y-=${SINK}*covered(transformed)*smoothstep(0.,.02,vWall);
        // Down the slope of a heap, and down its side at the wire, the picture runs on with the fall instead of being stretched.
        if(aBed.z<.5) vMapUv+=(aBed.w>.5?normal.xz:-objectNormal.xz*step(.5,normal.y))*bedAt(aBed.xy)*${(1 / TILE.bedding).toFixed(3)};
        vAt=transformed; vOpen=hollow(aBed.xy); vLip=aBed.z<.5?aBed.w:0.;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uShade, uFine; uniform float uSoil;
        varying vec2 vCage; varying float vKind; varying vec3 vObj; varying vec3 vAt; varying float vWall; varying float vOpen; varying float vLip;
        ${NOISE}
        ${SOILED}
        // Two offset samples blended by soft noise hide the ${TILE.bedding * 100} cm repeat.
        vec2 uvB(vec2 p){ return vec2(p.y,-p.x)*.93+vec2(.37,.71); }`,
      )
      .replace(
        '#include <normalmap_pars_fragment>',
        `#include <normalmap_pars_fragment>
        float heightAt(vec2 p, float m, float lod){
          return m<.01?textureLod(normalMap,p,lod).b:m>.99?textureLod(normalMap,uvB(p),lod).b
            :mix(textureLod(normalMap,p,lod).b,textureLod(normalMap,uvB(p),lod).b,m);
        }`,
      )
      .replace(
        '#include <map_fragment>',
        `float mixB=smoothstep(.36,.64,vn(vObj.xz*13.,3.));
        vec2 muv=vMapUv; vec3 pulp=vec3(.5), dipA=vec3(.5), dipB=vec3(.5);
        #ifdef FINE
          #define STEPS 14
          #define DEEP 1.
        #else
          // Fewer steps reach less far, or they would show as terraces.
          #define STEPS 9
          #define DEEP .6
        #endif
        vec3 toEye=cameraPosition-vAt; float away=length(toEye); toEye/=away;
        // Near level with the pile the pieces would smear, so the depth fades out there.
        float relief=vKind<.5&&vLip<.01?(1.-smoothstep(.8,1.6,away))*smoothstep(.12,.6,toEye.y):0.;
        // (Asked before the condition: with it inside, Windows would take the walk everywhere.)
        float grows=length(fwidth(vMapUv));
        if(relief>0.){
          // Walk the line of sight down into the gaps between the pieces. Heights are read softened: steep pits would smear.
          float lod=max(2.6,log2(grows*.7071*float(textureSize(normalMap,0).x))+1.);
          vec2 slide=-toEye.xz/max(toEye.y,.35)*${(DEPTH / TILE.bedding).toFixed(5)}*relief*DEEP;
          float d=0., before=0., h=1.-heightAt(muv,mixB,lod);
          for(int i=0;i<STEPS;i++){
            if(d>=h) break;
            before=h-d; d+=1./float(STEPS); h=1.-heightAt(vMapUv+slide*d,mixB,lod);
          }
          float past=max(d-h,0.); d-=d>0.?past/(float(STEPS)*max(past+before,1e-4)):0.;
          muv=vMapUv+slide*d;
        }
        #ifdef FINE
          pulp=texture2D(uFine,vKind<.5?muv*${(TILE.bedding / 0.034).toFixed(3)}:(vObj.xz+vObj.yy*.8)*36.).rgb;
        #endif
        if(vKind<.5){
          vec2 other=uvB(muv);
          diffuseColor.rgb*=mix(texture2D(map,muv).rgb,texture2D(map,other).rgb,mixB)*(1.1+(pulp.b-.5)*.22);
          // Deep between the pieces it is darker, and warm with light that came through paper.
          dipA=texture2D(normalMap,muv).rgb; dipB=texture2D(normalMap,other).rgb;
          float deep=1.-smoothstep(.15,.85,mix(dipA.b,dipB.b,mixB));
          diffuseColor.rgb*=mix(vec3(1.08),vec3(.78,.745,.68),deep);
        } else if(vKind<1.5) diffuseColor.rgb*=.9+.2*vn(vObj*330.)+(pulp.b-.5)*.3;
        float wet=vKind>1.1?0.:soiled(vCage,vObj.xz);
        diffuseColor.rgb=stain(diffuseColor.rgb,vObj.xz,wet);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vKind>1.5?.7:mix(.96,.62,wet);')
      .replace(
        '#include <normal_fragment_maps>',
        `if(vKind<.5){
          vec2 na=dipA.rg*2.-1., nb=dipB.rg*2.-1.;
          vec2 q=mix(na,vec2(-nb.y,nb.x),mixB)*.62+(pulp.rg*2.-1.)*.09;
          normal=normalize(tbn*vec3(q,1.));
        } else if(vKind<1.5) normal=normalize(normal+tbn*vec3((pulp.rg*2.-1.)*.55,0.));`,
      )
      .replace(
        '#include <aomap_fragment>',
        `float bedAO=vKind>1.1&&vKind<1.5?.85:(.12+.88*texture2D(uShade,vCage).r)*vOpen*mix(.8,1.,smoothstep(0.,.02,vWall));
        bedAO=mix(bedAO,max(bedAO,.75),smoothstep(0.,.4,vLip));
        reflectedLight.indirectDiffuse*=bedAO;
        reflectedLight.indirectSpecular*=bedAO;
        reflectedLight.directDiffuse*=mix(.6,1.,bedAO);`,
      );
  };
}

/** Loose lumps of paper (fluff.ts): each a small dome bent to its baked shape, turned, tipped and set in the bedding. */
export function fluffShader(u: Live, form: IUniform<Texture>, shape: IUniform<Texture>, grain: Texture, heights: Bedding): (s: Shader) => void {
  return s => {
    Object.assign(s.uniforms, {
      uDug: u.uDug,
      uReach: u.uReach,
      uLevel: u.uLevel,
      uShade: u.uShade,
      uSoil: u.uSoil,
      uForm: form,
      uShape: shape,
      uFine: { value: grain },
    });
    // aAt: x, height over the bedding (over the floor of the room when it lies on the table), z, turn. aForm: size, shape + when it goes, tilt, shade.
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aAt, aForm; uniform sampler2D uForm, uShade; uniform float uLevel, uSoil;
        varying vec3 vForm; varying vec4 vLie; varying vec4 vStain; varying vec3 vOut; varying float vOpen;
        ${field(heights)}
        ${NOISE}
        ${SOILED}`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `vec4 lie=vec4(cos(aAt.w),sin(aAt.w),cos(aForm.z),sin(aForm.z));
        vec3 objectNormal=vec3(lie.w*lie.y,lie.z,lie.w*lie.x);`,
      )
      .replace(
        '#include <begin_vertex>',
        `float kind=floor(aForm.y); vec2 cell=vec2(mod(kind,4.),floor(kind*.25));
        vec2 from=vec2(position.x,-position.z)/max(1e-4,length(position.xz));
        vForm.xy=(cell+.5+from*acos(clamp(position.y,-1.,1.))*${((FORM.fill / FORM.reach) * 0.5).toFixed(5)})*.25;
        vec3 rise=position*textureLod(uForm,vForm.xy,2.).a*${FORM.far.toFixed(2)};
        bool out_=aAt.y>.1;
        vec3 foot=vec3(aAt.x,out_?aAt.y:uLevel+bedAt(aAt.xz)+aAt.y,aAt.z);
        float shown=stands(foot,fract(aForm.y));
        rise.yz=vec2(rise.y*lie.z-rise.z*lie.w,rise.y*lie.w+rise.z*lie.z);
        vForm.z=rise.y;
        rise=vec3(rise.x*lie.x+rise.z*lie.y,rise.y,rise.z*lie.x-rise.x*lie.y);
        vOut=(viewMatrix*vec4(rise,0.)).xyz;
        vec3 transformed=foot+rise*aForm.x*shown-vec3(0.,(1.-shown)*.005,0.);
        // The whole lump is stained and shaded alike.
        vec2 cage=(aAt.xz-${ORIGIN})*${SCALE}; float wet=out_?0.:soiled(cage,aAt.xz);
        vLie=lie; vStain=vec4(stain(vec3(aForm.w),aAt.xz,wet),wet);
        vOpen=out_?.9:(.12+.88*textureLod(uShade,cage,0.).r)*hollow(aAt.xz);`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uForm, uShape, uFine;
        varying vec3 vForm; varying vec4 vLie; varying vec4 vStain; varying vec3 vOut; varying float vOpen;`,
      )
      .replace(
        '#include <map_fragment>',
        `vec3 pulp=mix(vec3(.79,.75,.665),texture2D(uForm,vForm.xy).rgb,.6)*.94;
        // Matted fibres.
        vec3 felt=texture2D(uFine,vForm.xy*5.5).rgb;
        pulp*=1.+(felt.b-.5)*.3;
        // Low down between its neighbours a lump is dim, and warm with light that has passed through paper.
        float deep=smoothstep(-.45,.3,vForm.z);
        diffuseColor.rgb*=vStain.rgb*pulp*mix(vec3(.92,.86,.76),vec3(1.),deep);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=mix(.97,.66,vStain.a);')
      .replace(
        '#include <normal_fragment_maps>',
        `vec3 lump=(texture2D(uShape,vForm.xy).xzy*2.-1.)*vec3(1.,1.,-1.);
        lump.yz=vec2(lump.y*vLie.z-lump.z*vLie.w,lump.y*vLie.w+lump.z*vLie.z);
        lump=vec3(lump.x*vLie.x+lump.z*vLie.y,lump.y,lump.z*vLie.x-lump.x*vLie.y);
        // Its outline frays into fibres instead of ending in the straight edges of the dome.
        float edge=dot(normalize(vOut),normalize(vViewPosition))+.2-(1.-felt.b)*.5;
        diffuseColor.a=clamp(edge/max(fwidth(edge),1e-4)+.5,0.,1.);
        if(diffuseColor.a<.02) discard;
        // Soft pulp passes light on, so its shading is never as hard as its shape.
        lump=normalize(lump+vec3(felt.r-.5,1.5,felt.g-.5)*vec3(.35,1.,.35));
        normal=normalize((viewMatrix*vec4(lump,0.)).xyz);
        // What we see of it faces us: where the picture's normals turn away at the rim they would draw a black line round every crumb.
        vec3 here=normalize(vViewPosition);
        normal=normalize(normal+here*max(0.,.3-dot(normal,here)));`,
      )
      .replace(
        '#include <aomap_fragment>',
        `float bedAO=vOpen*mix(.78,1.,deep);
        reflectedLight.indirectDiffuse*=bedAO;
        reflectedLight.indirectSpecular*=bedAO;
        reflectedLight.directDiffuse*=mix(.6,1.,bedAO);`,
      );
  };
}
