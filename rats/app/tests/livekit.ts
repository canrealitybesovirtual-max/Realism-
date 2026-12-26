/** Leaning over the cage with real bodies in it: what hand and rat do together, step by step. */
import { Object3D, Vector3 } from 'three';
import type { GameState, RatId } from '../src/core/types';
import type { Skins } from './fleshkit';
import { play, STEP, type Bones, type Play } from './playkit';

export class Live {
  private constructor(readonly g: Play) {}
  static async make(o: { seed?: number; trust?: number; skins?: Skins; change?: (s: GameState) => void } = {}): Promise<Live> {
    return new Live(
      await play({
        bodies: true,
        ...(o.skins && { skins: o.skins }),
        seed: o.seed ?? 5,
        change: s => {
          for (const r of Object.values(s.rats)) r.trust = o.trust ?? 0.8;
          o.change?.(s);
        },
      }),
    );
  }
  /** So many steps, each with the bodies where the minds have put them. */
  step(n = 1, each?: () => void): void {
    this.g.run(n * STEP, each);
  }
  /** Until something is so; false when it does not come about in that many seconds. */
  until(so: () => boolean, seconds: number, each?: () => void): boolean {
    for (let i = 0; i < seconds * 60 && !so(); i++) this.step(1, each);
    return so();
  }
  /** Leaning in before the open cage. */
  leanIn(): void {
    this.g.player.enter('lean');
    this.step(90);
    this.g.press('Open the door');
    this.step(200);
  }
  hover(p: Vector3): void {
    const q = this.g.shows(p);
    this.g.pointer('move', q.x, q.y);
  }
  press(p: Vector3): void {
    this.hover(p);
    const q = this.g.shows(p);
    this.g.pointer('down', q.x, q.y);
  }
  release(p: Vector3): void {
    const q = this.g.shows(p);
    this.g.pointer('up', q.x, q.y);
  }
  back(id: RatId): Vector3 {
    return this.g.views.get(id)!.backPos(new Vector3());
  }
  mouth(id: RatId): Vector3 {
    return this.g.views.get(id)!.mouthPos(new Vector3());
  }
  /** One who is out in the open. */
  out(): RatId | undefined {
    for (const [id, rt] of this.g.minds.runtimes)
      if (this.g.world.cover(rt.body.pos, 'cage') < 0.7 && rt.body.mode === 'ground' && rt.body.up.y > 0.9) return id;
    return undefined;
  }
  /** The hand that is seen, and a point of it. */
  get hand(): Bones | undefined {
    return this.g.arms.find(a => a.root.visible);
  }
  point(p: Vector3): Vector3 | null {
    const a = this.hand;
    return a ? new Vector3(p.x * a.side, p.y, p.z).applyQuaternion(a.turn).add(a.at) : null;
  }
  /** What the fingers hold: the treat, the clicker or the brush. */
  prop(k: 0 | 1 | 2 = 0): Object3D | null {
    const a = this.hand,
      o = a?.palm.children[k];
    return a && o?.visible ? o : null;
  }
  /** What a rat has in its mouth or its paws. */
  held(id: RatId): Object3D | null {
    const o = this.g.bodies!.dolls.get(id)!.root.getObjectByName('held');
    return o?.visible ? o : null;
  }
}
