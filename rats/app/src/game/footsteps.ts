import type * as THREE from 'three';
import type { Bus, RatId, RatRuntime, RatView } from '../core/types';

/** Paws heard further away than this are lost in the room tone. */
const EAR = 2.6;

interface Feet { down: [boolean, boolean, boolean, boolean]; air: boolean; rest: number }

/** Paw and landing sounds, taken from the moments the animator really puts a paw down. */
export class Footsteps {
  private readonly feet = new Map<RatId, Feet>();

  constructor(private readonly bus: Bus) {}

  update(dt: number, camera: THREE.Camera, runtimes: ReadonlyMap<RatId, RatRuntime>, views: ReadonlyMap<RatId, RatView>): void {
    for (const id of this.feet.keys()) if (!runtimes.has(id)) this.feet.delete(id);
    for (const [id, rt] of runtimes) {
      const paws = views.get(id)?.paws, b = rt.body;
      if (!paws) continue;
      let f = this.feet.get(id);
      if (!f) this.feet.set(id, (f = { down: [true, true, true, true], air: false, rest: 0 }));
      f.rest -= dt;
      const air = b.mode === 'air', near = 1 - b.pos.distanceTo(camera.position) / EAR, weight = Math.min(1.6, rt.rat.weight / 0.3);
      if (f.air && !air && near > 0) this.play('land', b, 0.25 + 0.35 * weight);
      f.air = air;
      // A wheel has its own sound; in the hands or on the shoulder paws are silent.
      const walks = (b.mode === 'ground' || b.mode === 'climb') && Math.abs(b.speed) + Math.abs(b.turn) * 0.05 > 0.03;
      for (let i = 0; i < 4; i++) {
        const was = f.down[i]!, now = paws[i]!;
        f.down[i] = now;
        if (!now || was || !walks || near <= 0 || f.rest > 0) continue;
        f.rest = 0.035;
        this.play('step', b, weight * (0.1 + Math.min(0.5, Math.abs(b.speed) * 0.7)) * (i < 2 ? 0.8 : 1));
      }
    }
  }

  private play(id: 'step' | 'land', b: RatRuntime['body'], gain: number): void {
    this.bus.emit('sound', { id, pos: [b.pos.x, b.pos.y, b.pos.z], gain, pitch: 1, surface: b.surface });
  }
}
