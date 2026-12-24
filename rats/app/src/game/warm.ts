/**
 * Behind the loading screen: everything that can come into the picture later is drawn once, so that no shader is compiled and no large
 * texture sent to the graphics chip while someone plays. What is hidden or out of view now is shown for that one frame. The room must have
 * been drawn as it is before: its reflections are photographed then, and must not show all this.
 */
import { DoubleSide, InstancedMesh, Mesh, MeshStandardMaterial, type DirectionalLight, type Object3D } from 'three';
import type { Stage } from '../core/types';
import { ballForm } from '../world/look/small';

let held: Mesh | null = null;
/** What rats carry in their mouths gets its material when the first one picks something up. This one is made the same way, so its shader is there by then. */
export function withHeld(samples: Object3D): Object3D {
  if (!held) {
    held = new Mesh(ballForm(), new MeshStandardMaterial({ vertexColors: true, roughness: 0.86, side: DoubleSide }));
    held.castShadow = held.receiveShadow = true;
  }
  return samples.add(held);
}

export function showAll(stage: Stage, samples: Object3D, draw: () => void): void {
  const undo: (() => void)[] = [() => stage.scene.remove(samples)];
  stage.scene.add(samples);
  stage.scene.traverse((o: Object3D) => {
    const { visible, frustumCulled } = o,
      light = o as DirectionalLight;
    if (light.isDirectionalLight) light.shadow.needsUpdate = true;
    // Three keys shadow shaders by the lamps it knew of when it first met them, and in the very first frame it knew of none.
    if (o.customDepthMaterial) o.customDepthMaterial.needsUpdate = true;
    if (visible && !frustumCulled) return;
    o.visible = true;
    o.frustumCulled = false;
    undo.push(() => {
      o.visible = visible;
      o.frustumCulled = frustumCulled;
    });
    // A pool that is empty now still needs its shader.
    if (o instanceof InstancedMesh && o.count === 0) {
      o.count = 1;
      undo.push(() => {
        o.count = 0;
      });
    }
  });
  draw();
  for (const f of undo) f();
}
