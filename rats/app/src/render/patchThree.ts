/** What is mended in three on its way into the game: how it reads now, and how it should. Used by vite.config.ts. */
const MENDS: readonly (readonly [string, string])[] = [
  // `compile` looks for lamps but not for the light grid (still so in 0.188), so everything it makes ready lacks the grid's lines and is
  // made a second time, while the picture stands still, when it is first drawn.
  [
    `			targetScene.traverseVisible( function ( object ) {

				if ( object.isLight && object.layers.test( camera.layers ) ) {`,
    `			targetScene.traverseVisible( function ( object ) {

				if ( object.isLightProbeGrid ) currentRenderState.pushLightProbeGrid( object );
				else if ( object.isLight && object.layers.test( camera.layers ) ) {`,
  ],
  // The shapes a face can take go to the graphics chip as a picture made here from the geometry, and made again after a lost context:
  // nobody reads it a second time (10 MB for the rats).
  [`			morphTextures.set( geometry, entry );`, `			morphTextures.set( geometry, entry );\n			texture.onUpdate = () => ( texture.image.data = null );`],
  // Every body and shape is brought up to date once per count of this number. Counted between gathering what is seen and drawing its shadows, all
  // of it is done twice, every bone of every rat; counted before, once. Three counts like this itself from 0.188 on.
  [
    `			projectObject( scene, camera, 0, _this.sortObjects );
`,
    `			this.info.render.frame ++;
			projectObject( scene, camera, 0, _this.sortObjects );
`,
  ],
  [
    `			this.info.render.frame ++;

			if ( this.info.autoReset`,
    `			if ( this.info.autoReset`,
  ],
  // A shader is kept under the lamps it was made among, also one that no lamp lights (shadow maps, the garden, what is drawn over a picture):
  // before the first picture, in the room and in the portrait studio each of them would be made anew, word for word the same.
  [
    `		function getProgram( material, scene, object ) {
`,
    `		const _dark = new WebGLLights().state;

		function getProgram( material, scene, object ) {
`,
  ],
  [
    `			const parameters = programCache.getParameters( material, lights.state, shadowsArray, scene, object, currentRenderState.state.lightProbeGridArray );`,
    `			const parameters = materialNeedsLights( material )
				? programCache.getParameters( material, lights.state, shadowsArray, scene, object, currentRenderState.state.lightProbeGridArray )
				: programCache.getParameters( material, _dark, _dark.sun, scene, object, _dark.sun );`,
  ],
];

export function patchThree(code: string): string {
  for (const [from, to] of MENDS) {
    if (code.split(from).length !== 2) throw new Error('three has changed: look at patchThree.ts');
    code = code.replace(from, () => to);
  }
  return code;
}
export const PATCHED = /three\/build\/three\.module\.js$/;
