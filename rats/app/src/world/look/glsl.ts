import type { DataTexture, IUniform, WebGLProgramParametersWithUniforms } from 'three';

export type Shader = WebGLProgramParametersWithUniforms;
/**
 * Value noise that does not depend on a texture: vn(vec3) in space, vn(vec2, z) in the plane z and vn(float, y, z) along a line, y and z whole
 * numbers. The three agree where they meet; the fewer directions, the fewer corners of the grid have to be worked out.
 */
export const NOISE = /* glsl */ `
const uvec3 GRID=uvec3(1597334673u,3812015801u,2798796415u);
uvec3 spot(vec3 i){ return uvec3(ivec3(i))*GRID; }
float h31(vec3 p){
  uvec3 q=spot(p);
  return float((q.x^q.y^q.z)*GRID.x)*2.3283064365386963e-10; // 0..1
}
float vnLine(uint x, uint yz, float f){
  vec2 c=vec2((uvec2(x,x+GRID.x)^yz)*GRID.x)*2.3283064365386963e-10;
  return mix(c.x,c.y,f);
}
float vnPlane(uvec3 q, vec2 f){
  uvec2 x=uvec2(q.x,q.x+GRID.x);
  vec4 c=vec4((uvec4(x,x)^uvec4(uvec2(q.y),uvec2(q.y+GRID.y))^q.z)*GRID.x)*2.3283064365386963e-10;
  c.xy=mix(c.xz,c.yw,f.x);
  return mix(c.x,c.y,f.y);
}
float vn(vec3 p){
  vec3 i=floor(p), f=p-i;
  f=f*f*(3.-2.*f);
  uvec3 q=spot(i);
  return mix(vnPlane(q,f.xy),vnPlane(uvec3(q.xy,q.z+GRID.z),f.xy),f.z);
}
float vn(vec2 p, float z){
  vec2 i=floor(p), f=p-i;
  return vnPlane(spot(vec3(i,z)),f*f*(3.-2.*f));
}
float vn(float x, float y, float z){
  float i=floor(x), f=x-i;
  uvec3 q=spot(vec3(i,y,z));
  return vnLine(q.x,q.y^q.z,f*f*(3.-2.*f));
}`;

/** Inputs of the materials that change while the game runs. */
export interface Live {
  /** Height field of the bedding. */
  uDug: IUniform<DataTexture>;
  uShade: IUniform<DataTexture>;
  uSoil: IUniform<number>;
  uRes: IUniform<number>;
  /** Level of the bedding in the world, and how far from the eye its loose lumps are drawn. */
  uLevel: IUniform<number>;
  uReach: IUniform<number>;
}

/** Size of the contact shade map of the bedding. */
export const SHADE = { nx: 60, nz: 100 };
