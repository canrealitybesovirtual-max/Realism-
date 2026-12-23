/** Where one looks from: turns the mode, the pointer and the rats into what the camera should show, and keeps the right thing sharp. */
import { Vector3 } from 'three';
import type { GameState, RatId } from '../core/types';
import { CAGE } from '../world/kinds';
import type { Ctx } from './ctx';
import { POINT } from './hand/limb';
import { Ease } from './ease';
import type { Side } from './hand/model';
import { Lens } from './lens';
import type { Needs } from './lean';
import { SEATS, clamp, facing, fovFor, introView, mazeView, smooth, type Seat } from './rig';
import { Watching } from './watching';

const SENSE = 0.0021;
const v = new Vector3(),
  at = new Vector3();

export class Eyes {
  seat: Seat = 'bed';
  readonly watching = new Watching();
  private readonly lens: Lens;
  private readonly needs: Needs = { hands: false, whole: false, still: false, arm: null, side: 0 };
  private focus = 0;
  private soft = 0;
  private sinceCard = 9;
  /** Looking hard at something from where one sits: 0 at ease, 1 as closely as eyes can. */
  private peer = 0;
  private readonly sight = new Ease(0.76);
  private readonly arm = { hand: new Vector3(), door: new Vector3() };

  constructor(private readonly c: Ctx) {
    this.lens = new Lens(c.world.materials.wire);
  }

  /** Dragging, two fingers, wheel and keys turned into looking around. Returns true when one wants to step back from the cage. */
  turn(dt: number, S: GameState['settings'], zoom: number): boolean {
    const { input, walker, rig, lean } = this.c,
      { mode } = this.c,
      k = SENSE * S.sensitivity * (rig.now.fov / 62),
      up = S.invertY ? -1 : 1;
    if (mode === 'walk' || mode === 'sit') {
      walker.look(input.drag.x * k, input.drag.y * k * up);
      if (mode === 'sit') this.peer = clamp(this.peer + input.zoom, 0, 1);
      return false;
    }
    if (mode !== 'lean') return false;
    const fit = S.sensitivity / Math.max(300, this.c.stage.renderer.domElement.clientHeight),
      aspect = this.c.stage.camera.aspect;
    if (input.drag.x || input.drag.y) lean.orbit(input.drag.x * fit * 1.4, input.drag.y * fit * 1.1 * up);
    if (input.pan.x || input.pan.y) lean.pan(input.pan.x * fit, input.pan.y * fit, aspect);
    if (input.x) lean.pan(-input.x * dt * 0.9, 0, aspect);
    return zoom !== 0 && lean.closer(zoom);
  }

  /** Fresh eyes for a new mode. */
  enter(from: number): void {
    this.watching.reset();
    this.c.lean.enter(from);
    this.card();
  }

  /**
   * What the mode wants the camera to show. `hands`: they are at work; `whole`: the cage as a whole matters; `who`: the rat it is about,
   * which is the chosen one unless a hand is busy with another; `side`: the hand that cannot be changed now, 1 the right one.
   */
  aim(dt: number, hands: boolean, whole: boolean, who: RatId | null, side: Side | 0): void {
    if ((this.sinceCard += dt) > 0.25) this.card();
    const { c } = this,
      { rig, walker, lean } = c,
      w = rig.want,
      a = c.stage.camera.aspect,
      S = c.state?.settings,
      still = S?.reducedMotion ?? false,
      fov = S?.fov ?? 62;
    switch (c.mode) {
      case 'walk':
      case 'sit':
        if (c.mode === 'walk') walker.eye(v, still);
        else {
          const s = SEATS[this.seat];
          v.set(s.x, s.y + (still ? 0 : Math.sin(c.clock * 1.4) * 0.0015), s.z);
        }
        w.x = v.x;
        w.y = v.y;
        w.z = v.z;
        w.yaw = walker.yaw;
        w.pitch = walker.pitch;
        // One who sits or crouches down to watch looks at one thing, not at the whole room.
        if (c.mode === 'walk') this.peer = 0;
        this.sight.to(0.76 - 0.38 * this.peer, 0.3, dt);
        w.fov = fovFor(fov * (c.mode === 'sit' ? this.sight.x : 1 - 0.3 * smooth(1.35, 0.95, walker.height)), a, 0.8, 92);
        break;
      case 'lean': {
        const n = this.needs;
        this.watching.update(dt, c.minds(), c.views(), c.space, who ?? c.selected, !!c.selected);
        n.hands = hands;
        n.whole = whole;
        n.still = still;
        n.side = side;
        n.arm = c.main?.inCage && c.main.shown ? this.arm : null;
        if (n.arm) {
          c.main.point(POINT.palm, this.arm.hand);
          this.arm.door.copy(c.main.goal.via);
        }
        lean.update(dt, c.state.housing, this.watching.shot, c.space.boxes, n, c.cover, a);
        lean.view(w, a);
        break;
      }
      case 'laptop': {
        const f = c.stage.laptopPose(a, v, at);
        facing(w, v, at);
        w.fov = f;
        break;
      }
      case 'maze':
        mazeView(w, a, v, at);
        break;
      case 'intro':
        introView(w, c.clock, a, still, v, at);
    }
  }

  /** How much of the picture the open rat card covers: at the side on wide screens, from below on narrow ones. */
  private card(): void {
    this.sinceCard = 0;
    const { cover } = this.c,
      el = this.c.selected ? document.querySelector('.ratpanel') : null;
    cover.right = cover.bottom = 0;
    if (!el) return;
    const r = el.getBoundingClientRect(),
      view = this.c.stage.renderer.domElement.getBoundingClientRect(),
      share = (part: number, all: number): number => clamp(part / all, 0, 0.6);
    if (r.width > view.width * 0.7) cover.bottom = share(view.bottom - r.top, view.height);
    else {
      // On a phone held sideways the buttons stand next to the card and cover as much again.
      const keys = this.c.input.touch ? document.querySelector('.prompts')?.getBoundingClientRect() : null,
        left = keys?.width ? Math.min(r.left, keys.left) : r.left,
        right = keys?.width ? Math.max(r.right, keys.right) : r.right;
      if (r.left + r.right > view.left + view.right) cover.right = share(view.right - left, view.width);
      else cover.right = -share(right - view.left, view.width);
    }
  }

  /** The eye focuses on the rat one looks at; everything far from it goes soft. */
  depth(dt: number, holding: RatId | null): void {
    const { c } = this,
      near = c.mode === 'lean' || c.mode === 'intro';
    this.soft += ((c.mode === 'lean' ? 1 : 0) - this.soft) * (1 - Math.exp(-dt * 4));
    if (!near) {
      if (this.focus) c.stage.setFocus(null);
      this.focus = 0;
      this.lens.set(1, this.soft < 0.02 ? 0 : this.soft);
      return;
    }
    const cam = c.stage.camera;
    cam.getWorldDirection(at);
    let want = v
      .set(CAGE.x + 0.1, CAGE.y + 0.12, CAGE.z)
      .sub(cam.position)
      .dot(at);
    // Of those in the middle of the picture the nearest is the one the eye goes to; the one that is followed has a small advantage.
    let best = 1e9;
    for (const [id, view] of c.views()) {
      const rt = c.minds().runtimes.get(id),
        followed = c.mode === 'lean' && id === this.watching.who;
      if (id !== holding && (!rt || rt.rat.where !== 'cage' || (followed && this.watching.shot.hidden && !c.selected))) continue;
      const along = view.headPos(v).sub(cam.position).dot(at),
        side = Math.sqrt(Math.max(0, v.lengthSq() - along * along)),
        off = side + 0.35 * along - (followed ? (id === c.selected ? 9 : 0.05) : 0) - (id === holding ? 99 : 0);
      if (along > 0.08 && (side < along * 0.6 || id === holding) && off < best) {
        best = off;
        want = along;
      }
    }
    want = Math.max(0.1, want);
    this.focus = this.focus ? this.focus + (want - this.focus) * (1 - Math.exp(-dt * 3.2)) : want;
    c.stage.setFocus(this.focus);
    this.lens.set(this.focus, this.soft < 0.02 ? 0 : this.soft);
  }
}
