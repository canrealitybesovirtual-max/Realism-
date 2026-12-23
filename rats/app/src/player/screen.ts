/** Where the laptop's screen lies on the page, so that the real interface can be laid exactly over it. */
import { Box3, Vector3 } from 'three';
import type { Stage } from '../core/types';

export class ScreenFrame {
  private readonly corners: Vector3[] = [];
  private readonly v = new Vector3();
  constructor(private readonly stage: Stage) {}
  send(ui: { setScreenRect?(x: number, y: number, w: number, h: number): void }): void {
    if (!ui.setScreenRect) return;
    const { screen } = this.stage.fixtures,
      cam = this.stage.camera,
      el = this.stage.renderer.domElement,
      r = el.getBoundingClientRect();
    if (!this.corners.length) {
      const b = new Box3().setFromBufferAttribute(screen.geometry.attributes.position as never);
      for (const x of [b.min.x, b.max.x])
        for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) this.corners.push(new Vector3(x, y, z));
    }
    let x0 = 9,
      x1 = -9,
      y0 = 9,
      y1 = -9;
    for (const p of this.corners) {
      this.v.copy(p).applyMatrix4(screen.matrixWorld).project(cam);
      x0 = Math.min(x0, this.v.x);
      x1 = Math.max(x1, this.v.x);
      y0 = Math.min(y0, this.v.y);
      y1 = Math.max(y1, this.v.y);
    }
    ui.setScreenRect(r.left + ((x0 + 1) / 2) * r.width, r.top + ((1 - y1) / 2) * r.height, ((x1 - x0) / 2) * r.width, ((y1 - y0) / 2) * r.height);
  }
}
