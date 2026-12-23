import type { Texture } from 'three';
import { CAGE } from '../kinds';
import { ROLL_GLSL, type Bedding } from '../bedding';
import { NOISE, type Live, type Shader } from './glsl';
import { TILE } from './textures';

/** What the parts of the bedding mesh are, in aBed.z. */
export const BED = { surface: 0, loose: 1, spilt: 1.25, dropping: 2 } as const;
/** How deep the gaps between the pieces look, metres. */
const DEPTH = 0.0052;

const C = CAGE;
const SCALE = `vec2(${(1 / (C.x1 - C.x0)).toFixed(5)},${(1 / (C.z1 - C.z0)).toFixed(5)})`;
const ORIGIN = `vec2(${C.x0.toFixed(4)},${C.z0.toFixed(4)})`;

/** The bedding's own shading: a dug height field, pieces with real depth between them, soiling and droppings. */
export function litterShader(u: Live, pulp: Texture, field: Bedding): (s: Shader) => void {
  return s => {
    s.uniforms.uDug = u.uDug;
    s.uniforms.uShade = u.uShade;
    s.uniforms.uSoil = u.uSoil;
    s.uniforms.uFine = { value: pulp };
    // aBed: anchor x,z of a loose piece (or the vertex itself), kind (see BED), soiling at which a dropping shows.
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute vec4 aBed; uniform sampler2D uDug, uShade; uniform float uSoil;
        varying vec2 vCage; varying float vKind; varying vec3 vObj; varying vec3 vAt; varying float vWall;
        ${ROLL_GLSL}
        float dugAt(vec2 p){
          vec2 q=(p-${ORIGIN})*${SCALE}, n=vec2(${field.nx}.,${field.nz}.);
          return texture2D(uDug,(q*(n-1.)+.5)/n).r;
        }
        float bedAt(vec2 p){ return roll(p)+dugAt(p); }`,
      )
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        if(aBed.z<.5){
          vec2 a=aBed.xy, e=vec2(.012,0.);
          float gx=bedAt(a+e)-bedAt(a-e), gz=bedAt(a+e.yx)-bedAt(a-e.yx);
          objectNormal=normalize(objectNormal+vec3(-gx,0.,-gz)/(2.*e.x));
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
        if(abs(aBed.z-1.25)>.1) transformed.y+=bedAt(aBed.xy);
        vAt=transformed;`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform sampler2D uShade, uFine; uniform float uSoil;
        varying vec2 vCage; varying float vKind; varying vec3 vObj; varying vec3 vAt; varying float vWall;
        ${NOISE}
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
        `float mixB=smoothstep(.36,.64,vn(vec3(vObj.xz*13.,3.))), patchy=vn(vec3(vObj.xz*7.,1.));
        vec2 muv=vMapUv; vec3 pulp=vec3(.5);
        #ifdef FINE
          vec3 toEye=cameraPosition-vAt; float away=length(toEye); toEye/=away;
          // Near level with the pile the pieces would smear, so the depth fades out there.
          float relief=vKind<.5?(1.-smoothstep(.45,1.,away))*smoothstep(.12,.6,toEye.y):0.;
          if(relief>0.){
            // Walk the line of sight down into the gaps between the pieces. Heights are read softened: steep pits would smear.
            float lod=max(2.6,log2(length(fwidth(vMapUv))*724.)+1.);
            vec2 slide=-toEye.xz/max(toEye.y,.35)*${(DEPTH / TILE.bedding).toFixed(5)}*relief;
            float d=0., before=0., h=1.-heightAt(muv,mixB,lod);
            for(int i=0;i<14;i++){
              if(d>=h) break;
              before=h-d; d+=1./14.; h=1.-heightAt(vMapUv+slide*d,mixB,lod);
            }
            float past=max(d-h,0.); d-=d>0.?past/(14.*max(past+before,1e-4)):0.;
            muv=vMapUv+slide*d;
          }
          pulp=texture2D(uFine,vKind<.5?muv*${(TILE.bedding / 0.034).toFixed(3)}:(vObj.xz+vObj.yy*.8)*36.).rgb;
        #endif
        if(vKind<.5){
          diffuseColor.rgb*=mix(texture2D(map,muv).rgb,texture2D(map,uvB(muv)).rgb,mixB)*(1.+(pulp.b-.5)*.22);
        } else if(vKind<1.5) diffuseColor.rgb*=.9+.2*vn(vObj*330.)+(pulp.b-.5)*.3;
        // Rats choose corners: soiling spreads from there and darkens the crumbs it wets.
        float corner=smoothstep(.62,.12,length((min(vCage,1.-vCage))*vec2(1.,1.65)/.42));
        float wet=smoothstep(.0,.35,uSoil*(.35+corner*1.1)+(vn(vec3(vObj.xz*19.,2.))-.75)*.55)*min(1.,uSoil*2.2);
        if(vKind>1.1) wet=0.;
        diffuseColor.rgb*=mix(vec3(1.),vec3(.60,.49,.31),wet)*mix(1.,.93,uSoil*patchy);`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=vKind>1.5?.7:mix(.96,.62,wet);')
      .replace(
        '#include <normal_fragment_maps>',
        `if(vKind<.5){
          vec2 na=texture2D(normalMap,muv).rg*2.-1., nb=texture2D(normalMap,uvB(muv)).rg*2.-1.;
          vec2 q=mix(na,vec2(-nb.y,nb.x),mixB)*1.1+(pulp.rg*2.-1.)*.12;
          normal=normalize(tbn*vec3(q,1.));
        } else if(vKind<1.5) normal=normalize(normal+tbn*vec3((pulp.rg*2.-1.)*.55,0.));`,
      )
      .replace(
        '#include <aomap_fragment>',
        `float bedAO=vKind>1.1&&vKind<1.5?.85:(.12+.88*texture2D(uShade,vCage).r)*mix(.7,1.,smoothstep(0.,.03,vWall));
        reflectedLight.indirectDiffuse*=bedAO;
        reflectedLight.indirectSpecular*=bedAO;
        reflectedLight.directDiffuse*=mix(.6,1.,bedAO);`,
      );
  };
}
