/** Where the laptop's screen lies on the page, so that the real interface can be laid exactly over it. */
import { Vector3 } from 'three';
import type { Stage } from '../core/types';

/** Lower left, lower right, upper left, upper right. */
const SIDES = [
  [-1, -1],
  [1, -1],
  [-1, 1],
  [1, 1],
] as const;

export class ScreenFrame {
  private readonly corners: Vector3[] = [];
  private readonly seen = SIDES.map(() => new Vector3());
  constructor(private readonly stage: Stage) {}

  /** The vertex farthest out toward each corner of the picture. */
  private measure(): void {
    const { screen } = this.stage.fixtures,
      at = screen.geometry.attributes.position!,
      v = new Vector3();
    for (const [sx, sy] of SIDES) {
      const best = new Vector3();
      let most = -Infinity;
      for (let i = 0; i < at.count; i++) {
        v.fromBufferAttribute(at, i);
        const far = v.x * sx + v.y * sy;
        if (far <= most) continue;
        most = far;
        best.copy(v);
      }
      this.corners.push(best);
    }
  }

  send(ui: { setScreenRect?(x: number, y: number, w: number, h: number): void }): void {
    if (!ui.setScreenRect) return;
    if (!this.corners.length) this.measure();
    const { screen } = this.stage.fixtures,
      cam = this.stage.camera,
      r = this.stage.renderer.domElement.getBoundingClientRect(),
      [ll, lr, ul, ur] = this.seen as [Vector3, Vector3, Vector3, Vector3];
    for (let i = 0; i < 4; i++) this.seen[i]!.copy(this.corners[i]!).applyMatrix4(screen.matrixWorld).project(cam);
    // The lid leans back a little, so its picture is not quite square: the page takes the largest upright rectangle inside it.
    const x0 = Math.max(ll.x, ul.x),
      x1 = Math.min(lr.x, ur.x),
      y0 = Math.max(ll.y, lr.y),
      y1 = Math.min(ul.y, ur.y);
    ui.setScreenRect(r.left + ((x0 + 1) / 2) * r.width, r.top + ((1 - y1) / 2) * r.height, ((x1 - x0) / 2) * r.width, ((y1 - y0) / 2) * r.height);
  }
}
