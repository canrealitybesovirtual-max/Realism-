/**
 * Three's `compile` looks for lamps but not for the light grid (still so in 0.188), so everything it makes ready lacks the grid's lines
 * and is made a second time, while the picture stands still, when it is first drawn. Used by vite.config.ts.
 */
const FROM = `			targetScene.traverseVisible( function ( object ) {

				if ( object.isLight && object.layers.test( camera.layers ) ) {`,
  TO = FROM.replace('if (', 'if ( object.isLightProbeGrid ) currentRenderState.pushLightProbeGrid( object );\n\t\t\t\telse if (');

export function patchThree(code: string): string {
  if (code.split(FROM).length !== 2) throw new Error('three has changed: look at patchThree.ts');
  return code.replace(FROM, TO);
}
export const PATCHED = /three\/build\/three\.module\.js$/;
