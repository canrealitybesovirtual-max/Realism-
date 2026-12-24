/**
 * Looking past the bars. A lens is wider than a cage bar, so a bar right in front of it hides only a part of the light: it turns into a wide, faint
 * band while a rat behind it stays sharp. The picture chain blurs what it has a depth for; thin bars in front of a sharp rat need this done exactly,
 * and it costs nothing, so it also works where there is no picture chain. Side by side such bands would still lie over the picture as a pale fog,
 * as they do in photographs taken through a cage, so one does what the photographer does: with the lens at the wire the bars before it are gone,
 * and so are those between the lens and the rat. Extends the wire's own material.
 */
import { Vector3, type IUniform, type MeshStandardMaterial, type WebGLProgramParametersWithUniforms } from 'three';

/** Width of the lens, metres: a portrait lens, wide open. */
const LENS = 0.042;

export class Lens {
  private readonly width: IUniform<number> = { value: 0 };
  private readonly focus: IUniform<number> = { value: 1 };
  private readonly rat: IUniform<Vector3> = { value: new Vector3(0, 0, 1) };
  private readonly round: IUniform<number> = { value: 0.1 };
  private readonly gone: IUniform<number> = { value: 0 };
  private amount = 0;

  constructor(private readonly wire: MeshStandardMaterial) {
    const before = wire.onBeforeCompile.bind(wire),
      key = wire.customProgramCacheKey();
    wire.onBeforeCompile = (s: WebGLProgramParametersWithUniforms, renderer) => {
      before(s, renderer);
      s.uniforms.uLens = this.width;
      s.uniforms.uSharp = this.focus;
      s.uniforms.uRat = this.rat;
      s.uniforms.uRound = this.round;
      s.uniforms.uGone = this.gone;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uLens, uSharp; varying float vThin;').replace(
        '#include <project_vertex>',
        // What the lens sees of a bar: its width and the cross-section of the cone of light at that distance, one laid over the other.
        `{ float away = - ( modelViewMatrix * ( instanceMatrix * vec4( 0.0, position.y, 0.0, 1.0 ) ) ).z;
          float bar = length( instanceMatrix[0].xyz ) * length( transformed.xz ) + 1e-6, cone = 0.5 * uLens * abs( 1.0 - max( away, 0.0 ) / uSharp );
          vThin = min( cone, 0.024 ) / ( bar + min( cone, 0.024 ) ); transformed.xz *= 1.0 / ( 1.0 - vThin ); }
        #include <project_vertex>`,
      );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vThin; uniform vec3 uRat; uniform float uRound, uGone;')
        .replace(
          '#include <metalnessmap_fragment>',
          // Soft toward the sides; a little less light is held back than by the bar itself, as two eyes would have it. Worked out before the
          // light, which a bar that cannot be seen does without.
          `{ float round = clamp( dot( normalize( vNormal ), normalize( vViewPosition ) ), 0.0, 1.0 ), away = vViewPosition.z;
          diffuseColor.a *= mix( 1.0, ( 1.0 - vThin ) * 1.1 * round * round, smoothstep( 0.0, 0.35, vThin ) );
          float near = 1.0 - smoothstep( 0.26, 0.56, away );
          if ( uRat.z < 0.0 ) {
            float beside = distance( vViewPosition.xy * uRat.z / away, uRat.xy ), before = smoothstep( 0.015, 0.05, - uRat.z - away );
            near = max( near, before * ( 1.0 - smoothstep( 0.8 * uRound, 1.8 * uRound, beside ) ) * ( 1.0 - smoothstep( 0.55, 0.95, away ) ) );
          }
          diffuseColor.a *= 1.0 - uGone * near;
          if ( diffuseColor.a < 0.004 ) discard; }
        #include <metalnessmap_fragment>`,
        )
        .replace(
          '#include <opaque_fragment>',
          // What is left of a bar in front is a shade, never a light: its glint and most of its shine are spread too wide to be seen.
          `outgoingLight = max( vec3( 0.0 ), outgoingLight - 0.9 * vThin * reflectedLight.directSpecular ) * ( 1.0 - 0.55 * vThin );
        #include <opaque_fragment>`,
        );
    };
    wire.customProgramCacheKey = () => `${key}-lens`;
  }

  /** `metres` to what is sharp, `amount` 0..1 of the effect. */
  set(metres: number, amount: number): void {
    this.focus.value = Math.max(0.05, metres);
    this.width.value = LENS * amount;
    this.gone.value = this.amount = amount;
    // Bars that are only a veil must not count as the nearest thing for what is blurred by depth.
    this.wire.depthWrite = amount < 0.02;
  }
  /** The rat to be seen, in the frame of the camera, how much room it takes, and how far (0..1) it hangs on the bars itself. After `set`. */
  past(rat: Vector3 | null, round: number, grip: number): void {
    if (rat) this.rat.value.copy(rat);
    else this.rat.value.set(0, 0, 1);
    this.round.value = round;
    this.gone.value = this.amount * (1 - grip);
  }
}
