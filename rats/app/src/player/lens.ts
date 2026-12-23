/**
 * Looking past the bars. A lens is wider than a cage bar, so a bar right in front of it hides only a part of the light: it turns into a wide, faint
 * band and all but disappears, while a rat behind it stays sharp. The picture chain blurs what it has a depth for; thin bars in front of a sharp rat
 * need this done exactly, and it costs nothing, so it also works where there is no picture chain. Extends the wire's own material.
 */
import type { IUniform, MeshStandardMaterial, WebGLProgramParametersWithUniforms } from 'three';

/** Width of the lens, metres: a portrait lens, wide open. */
const LENS = 0.042;

export class Lens {
  private readonly width: IUniform<number> = { value: 0 };
  private readonly focus: IUniform<number> = { value: 1 };

  constructor(private readonly wire: MeshStandardMaterial) {
    const before = wire.onBeforeCompile.bind(wire),
      key = wire.customProgramCacheKey();
    wire.onBeforeCompile = (s: WebGLProgramParametersWithUniforms, renderer) => {
      before(s, renderer);
      s.uniforms.uLens = this.width;
      s.uniforms.uSharp = this.focus;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLens, uSharp; varying float vThin;').replace(
        '#include <project_vertex>',
        // What the lens sees of a bar: its width and the cross-section of the cone of light at that distance, one laid over the other.
        `{ float away = - ( modelViewMatrix * ( instanceMatrix * vec4( 0.0, position.y, 0.0, 1.0 ) ) ).z;
          float bar = length( instanceMatrix[0].xyz ) * length( transformed.xz ) + 1e-6, cone = 0.5 * uLens * abs( 1.0 - max( away, 0.0 ) / uSharp );
          vThin = min( cone, 0.024 ) / ( bar + min( cone, 0.024 ) ); transformed.xz *= 1.0 / ( 1.0 - vThin ); }
        #include <project_vertex>`,
      );
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vThin;').replace(
        '#include <opaque_fragment>',
        // Soft toward the sides; a little less light is held back than by the bar itself, as two eyes would have it.
        // The sun's glint is spread over the whole band as well, or it would hang in the picture as a white streak.
        `{ float round = clamp( dot( normalize( vNormal ), normalize( vViewPosition ) ), 0.0, 1.0 );
          diffuseColor.a *= mix( 1.0, ( 1.0 - vThin ) * 1.1 * round * round, smoothstep( 0.0, 0.35, vThin ) );
          outgoingLight -= 0.9 * vThin * reflectedLight.directSpecular; }
        #include <opaque_fragment>`,
      );
    };
    wire.customProgramCacheKey = () => `${key}-lens`;
  }

  /** `metres` to what is sharp, `amount` 0..1 of the effect. */
  set(metres: number, amount: number): void {
    this.focus.value = Math.max(0.05, metres);
    this.width.value = LENS * amount;
    // Bars that are only a veil must not count as the nearest thing for what is blurred by depth.
    this.wire.depthWrite = amount < 0.02;
  }
}
