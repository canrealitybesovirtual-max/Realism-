/** Where one looks from: turns the mode, the pointer and the rats into what the camera should show, and keeps the right thing sharp. */
import { Vector3 } from 'three';
import type { GameState, RatId } from '../core/types';
import { CAGE, D } from '../world/kinds';
import type { Ctx } from './ctx';
import { POINT } from './hand/limb';
import { Ease } from './ease';
import type { Side } from './hand/model';
import { Lens } from './lens';
import { NEAR_BED, type Needs, type Nest } from './lean';
import { Regard } from './regard';
import { SEATS, clamp, facing, fovFor, introView, mazeView, smooth, type Seat } from './rig';
import { Sight } from './sight';
import { EYE } from './walk';
import { Watching } from './watching';

const SENSE = 0.0021;
/** Seconds the picture chain takes to follow the focus. */
const STAGE_LAG = 0.14;
/** Seconds a picture made for something held out stays when the hand draws back. */
const WAITS = 5;
const v = new Vector3(),
  at = new Vector3();

/** How closely one looks at a rat one has sat down beside, 0 at ease, 1 as closely as eyes can. */
const CLOSE = 0.6;

export class Eyes {
  seat: Seat = 'bed';
  readonly watching = new Watching();
  /** Sitting or crouching beside a rat one looks at it. */
  readonly regard = new Regard();
  private readonly lens: Lens;
  private readonly sight = new Sight();
  private readonly taken = { right: 0, bottom: 0 };
  private readonly needs: Needs = {
    hands: false,
    whole: false,
    still: false,
    hold: false,
    arm: null,
    side: 0,
    held: null,
    by: 1,
    nest: null,
    work: null,
  };
  private focus = 0;
  /** Whose eyes are sharp (or that it is the hand), how far the focus still is from them, and how fast it moves, metres a second. */
  private sharp: RatId | null = null;
  private slip = 0;
  private pull = 0;
  private soft = 0;
  private grip = 0;
  private waits = 0;
  private sinceCard = 9;
  /** There is a rat in the hands. */
  private holds = false;
  /** Looking hard at something from where one sits: 0 at ease, 1 as closely as eyes can. */
  private peer = 0;
  private readonly angle = new Ease(0.76);
  private readonly nest: Nest = { at: new Vector3(), yaw: 0 };
  private readonly arm = { hand: new Vector3(), tip: new Vector3(), wrist: new Vector3(), door: new Vector3(), side: 1, there: false };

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
      const with_ = this.regard.on;
      this.regard.update(dt, this.c, this.c.stage.camera.position);
      if (with_ && !this.regard.on) this.peer = 0;
      return false;
    }
    if (mode !== 'lean') return false;
    const { drag, pan } = input,
      { aspect } = this.c.stage.camera;
    if (drag.x || drag.y || pan.x || pan.y) {
      // (Asking the page for a size makes it lay itself out: only when there is something to measure by it.)
      const fit = S.sensitivity / Math.max(300, this.c.stage.renderer.domElement.clientHeight);
      if (drag.x || drag.y) lean.orbit(drag.x * fit * 1.4, drag.y * fit * 1.1 * up);
      if (pan.x || pan.y) lean.pan(pan.x * fit, pan.y * fit, aspect);
    }
    if (input.x) lean.pan(-input.x * dt * 0.9, 0, aspect);
    return zoom !== 0 && lean.closer(zoom);
  }

  /** Sitting down: beside a rat one looks at it closely, else at the whole room, until one has had enough of the one or the other. */
  settle(id: RatId | null): void {
    this.regard.begin(id);
    this.peer = id ? CLOSE : 0;
  }

  /** Fresh eyes for a new mode. */
  enter(from: number): void {
    this.watching.reset();
    this.c.lean.enter(from);
    this.card();
  }

  /**
   * What the mode wants the camera to show. `hands`: they are at work; `whole`: the cage as a whole matters; `who`: the rat it is about,
   * which is the chosen one unless a hand is busy with another; `side`: the hand that cannot be changed now, 1 the right one; `offering`:
   * a treat or an open hand is held out; `nest`: the open nest box one looks into.
   */
  aim(dt: number, hands: boolean, whole: boolean, who: RatId | null, side: Side | 0, offering: boolean, nest: string | null): void {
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
        this.angle.to(0.76 - 0.38 * this.peer, 0.3, dt);
        w.fov = fovFor(fov * (c.mode === 'sit' ? this.angle.x : 1 - 0.3 * smooth(EYE, 0.95, walker.height)), a, 0.8, 92);
        break;
      case 'lean': {
        const n = this.needs,
          { main } = c;
        this.sight.sync(c.space);
        this.watching.update(dt, c.minds(), c.views(), this.sight, c.stage.camera.position, c.space.top, who ?? c.selected, !!c.selected);
        n.hands = hands;
        n.whole = whole;
        n.still = still;
        n.side = side;
        // Something is held out: whoever comes, comes into a picture that waits.
        const offered = offering && !whole && !c.busy;
        // Between two treats the hand is gone for a moment, the picture is not.
        this.waits = offered ? WAITS : whole || c.busy || !hands ? 0 : Math.max(0, this.waits - dt);
        n.hold = this.waits > 0;
        // (Not while it is still on its way across the room, or one would look round for it.)
        n.held = offered && main?.shown && main.at.x < CAGE.x1 + 0.35 && !c.state.housing.doorOpen ? main.point(POINT.palm, this.arm.hand) : null;
        n.by = main?.side ?? 1;
        n.work = c.work;
        n.nest = nest && c.world.nestView(nest, this.nest.at, v) ? this.nest : null;
        if (n.nest) this.nest.yaw = Math.atan2(v.z, v.x);
        n.arm = main?.inCage && main.shown ? this.arm : null;
        if (n.arm) {
          // While something is held out: where the hand goes, so that eye and hand get there together. At work: where it is.
          const { at: from, turn } = n.hold ? main.goal : main;
          for (const [k, o] of [
            ['hand', POINT.palm],
            ['tip', c.tool === 'treat' ? POINT.pinch : POINT.palm],
          ] as const) {
            this.arm[k].copy(o).x *= main.side;
            this.arm[k].applyQuaternion(turn).add(from);
          }
          this.arm.wrist.copy(from);
          this.arm.door.copy(main.goal.via);
          this.arm.side = main.side;
          this.arm.there = main.inside;
        }
        n.takes = this.holds && n.arm?.there ? this.arm.hand : null;
        // On an upright phone the buttons stand on the lower part of a picture that one looks at for long.
        this.taken.right = c.cover.right;
        this.taken.bottom = c.cover.bottom + (n.nest && c.input.touch && a < 1 ? 0.2 : 0);
        lean.update(dt, c.state.housing, this.watching.shot, this.sight, n, this.taken, a);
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

  /** How much of the picture the open rat card covers, at the side on wide screens, from below on narrow ones, and the buttons below a rat in the hands. */
  private card(): void {
    this.sinceCard = 0;
    const { cover, selected } = this.c,
      el = selected ? document.querySelector('.ratpanel') : null,
      keep = this.holds;
    cover.right = cover.bottom = cover.keys = 0;
    if (!el && !keep) return;
    const view = this.c.stage.renderer.domElement.getBoundingClientRect(),
      share = (part: number, all: number): number => clamp(part / all, 0, 0.6);
    if (keep)
      for (const b of document.querySelectorAll('.prompts button')) {
        const k = b.getBoundingClientRect(),
          mid = (view.left + view.right) / 2;
        if (k.left < mid + 0.2 * view.width && k.right > mid - 0.2 * view.width)
          cover.keys = Math.max(cover.keys, share(view.bottom - k.top, view.height));
      }
    if (!el) return;
    const r = el.getBoundingClientRect();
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
    this.holds = holding !== null;
    const { c } = this,
      near = c.mode === 'lean' || c.mode === 'intro';
    this.soft += ((c.mode === 'lean' ? 1 : 0) - this.soft) * (1 - Math.exp(-dt * 4));
    if (!near) {
      if (this.focus) c.stage.setFocus(null);
      this.focus = 0;
      this.lens.set(1, this.soft < 0.02 ? 0 : this.soft);
      return;
    }
    const cam = c.stage.camera,
      lean = c.mode === 'lean',
      { who, shot } = this.watching;
    cam.getWorldDirection(at);
    let want = v
      .set(CAGE.x + 0.1, CAGE.y + 0.12, CAGE.z)
      .sub(cam.position)
      .dot(at);
    const { nest } = this.needs;
    // The one that is followed is sharp, or the doorway it will come out of. When one looks away from it, the nearest in the middle of the picture is.
    let best = 1e9,
      sharp: RatId | null = null;
    if (lean && nest && !holding) {
      v.copy(nest.at).y += NEAR_BED;
      want = v.sub(cam.position).dot(at);
      sharp = 'nest';
    } else if (!lean || !shot.empty || holding)
      for (const [id, view] of c.views()) {
        const rt = c.minds().runtimes.get(id),
          followed = lean && id === who;
        if (id !== holding && rt?.rat.where !== 'cage') continue;
        (followed ? v.copy(shot.parts[0]!) : view.headPos(v)).sub(cam.position);
        const along = v.dot(at),
          side = Math.sqrt(Math.max(0, v.lengthSq() - along * along)),
          off = side + 0.35 * along - (followed ? 9 : 0) - (id === holding ? 99 : 0);
        if (along > 0.08 && (side < along * (followed ? 1.2 : 0.6) || id === holding) && off < best) {
          best = off;
          // Of one in its hide what shows is a hand's breadth behind the doorway.
          want = along + (followed && shot.hidden ? 0.05 : 0);
          sharp = id;
        }
      }
    // Nobody has come yet: then the hand is what one looks at.
    else if (this.needs.arm) {
      want = v.copy(this.arm.hand).sub(cam.position).dot(at);
      sharp = 'hand';
    }
    want = Math.max(0.1, want);
    // From one to another the focus is pulled gently; once there it stays on the eyes, however fast they come nearer.
    if (sharp !== this.sharp) this.slip = this.focus ? this.focus - want : 0;
    this.sharp = sharp;
    this.slip *= Math.exp(-dt * 3.2);
    const was = this.focus;
    this.focus = want + this.slip;
    if (dt > 0) this.pull += (clamp(was ? (this.focus - was) / dt : 0, -1.6, 1.6) - this.pull) * (1 - Math.exp(-dt * 18));
    // Half behind the wheel, or in its box, it sits in the shade: the eye opens for that.
    const lit =
      who && sharp === who && !shot.empty ? this.sight.share(v.copy(shot.parts[3]!).addScaledVector(c.stage.light.keyDir, 0.8), shot.parts) : 1;
    c.stage.setFocus(Math.max(0.1, this.focus + this.pull * STAGE_LAG), sharp === 'nest' ? 0 : lit);
    this.lens.set(this.focus, this.soft < 0.02 ? 0 : this.soft);
    if (!lean) return;
    // Bars it holds on to stay, or it would hang in the air.
    const b = who ? c.minds().runtimes.get(who)?.body : undefined,
      holds = b?.mode === 'climb' && b.pos.x > CAGE.x1 - 0.06;
    this.grip += ((holds ? 1 : 0) - this.grip) * (1 - Math.exp(-dt * 3));
    const seen = nest?.at ?? (shot.empty ? null : shot.at);
    this.lens.past(seen && v.copy(seen).applyMatrix4(cam.matrixWorldInverse), nest ? D.nest.x / 2 : 0.55 * shot.width, this.grip);
  }
}
