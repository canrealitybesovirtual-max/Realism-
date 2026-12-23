import type { DataTexture, IUniform, WebGLProgramParametersWithUniforms } from 'three';

export type Shader = WebGLProgramParametersWithUniforms;
/** Value noise that does not depend on a texture. */
export const NOISE = /* glsl */ `
float h31(vec3 p){
  uvec3 q=uvec3(ivec3(p))*uvec3(1597334673u,3812015801u,2798796415u);
  return float((q.x^q.y^q.z)*1597334673u)/4294967295.;
}
float vn(vec3 p){
  vec3 i=floor(p), f=fract(p);
  f=f*f*(3.-2.*f);
  float a=mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y);
  float b=mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y);
  return mix(a,b,f.z);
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
