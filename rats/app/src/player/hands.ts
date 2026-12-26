/** The two hands: which of them does the work, what they are busy with, and what each does in a frame. */
import { Object3D, Vector3 } from 'three';
import type { RatId } from '../core/types';
import { CAGE } from '../world/kinds';
import type { Carrying } from './carrying';
import { above, level, type Ctx, type Task } from './ctx';
import { Limb, POINT } from './hand/limb';
import { loadHand, type Side } from './hand/model';
import type { PropId } from './hand/props';
import type { Placing } from './placing';
import { LYING, WALL, doorZ, grip } from './reach';
import { smooth, wrap } from './rig';
import { Touching, corner } from './touching';

const TRY = grip(),
  UP = new Vector3(0, 1, 0),
  v = new Vector3(),
  f = new Vector3();
/** A press this long on a rat is a stroke, a shorter one picks it out. */
const PRESS = 0.13;

export class Hands {
  readonly ready: Promise<void>;
  /** Right and left, once they are loaded. */
  private limbs: readonly [Limb, Limb] | null = null;
  private model: { dispose(): void } | null = null;
  private dead = false;
  private task: Task | null = null;
  /** It has not begun yet. */
  private fresh = false;
  private readonly trunk = new Object3D();
  /** What follows the present task. */
  private then: (() => void) | null = null;
  private signing: Task | null = null;
  private pet: RatId | null = null;
  private petAfter = 0;
  /** Seconds the clicker stays up in the other hand, and seconds its button is down. */
  private offUp = 0;
  private pressed = 0;

  constructor(
    private readonly c: Ctx,
    private readonly touching: Touching,
    private readonly carry: Carrying,
    private readonly placing: Placing,
    /** What can be done next has changed. */ private readonly changed: () => void,
  ) {
    this.ready = this.load();
  }

  private async load(): Promise<void> {
    const { c } = this,
      memory = (navigator as { deviceMemory?: number }).deviceMemory ?? 8,
      model = await loadHand(c.stage.quality === 'low' || memory < 4);
    if (this.dead) {
      model.dispose();
      return;
    }
    const arms = [new Limb(model.arm(1), 1), new Limb(model.arm(-1), -1)] as const;
    for (const l of arms) {
      c.props.equip(l.arm);
      c.stage.scene.add(l.arm.root);
    }
    this.model = model;
    this.limbs = arms;
    this.choose();
  }
  dispose(): void {
    this.dead = true;
    this.cancel();
    for (const l of this.limbs ?? []) l.arm.root.removeFromParent();
    this.model?.dispose();
  }

  get there(): boolean {
    return this.limbs !== null;
  }
  /** At a task that runs until it is done. */
  get busy(): boolean {
    return this.task !== null;
  }
  /** One of them is in the cage. */
  get inside(): boolean {
    return this.there && (this.c.main.inside || this.c.off.inside);
  }
  /** Still on one's way across the room: to the cage, or from the laptop to where the feet stand. */
  get far(): boolean {
    const { mode } = this.c,
      { now, want, arrived } = this.c.rig;
    if (arrived === 1) return false;
    return mode === 'lean' ? Math.hypot(now.x - WALL, now.z - doorZ) > 1.1 : mode === 'walk' && Math.hypot(now.x - want.x, now.z - want.z) > 0.6;
  }
  /** In the middle of something that the same hand has to finish. */
  get bound(): boolean {
    return this.busy || !!this.carry.holding || !!this.touching.petting || !!this.signing || this.offUp > 0;
  }

  // ─────────────────────────────── tasks
  /** `has`: what is in the hand when it begins. */
  start(t: Task, then: (() => void) | null = null, has: PropId | null = null): boolean {
    if (this.task || !this.limbs) return false;
    this.touching.stop();
    if (this.offUp > 0) this.c.off.rest();
    this.offUp = 0;
    this.pet = null;
    this.task = t;
    this.fresh = true;
    this.then = then;
    this.equip(has);
    this.changed();
    return true;
  }
  cancel(): void {
    const t = this.task;
    this.task = null;
    t?.return();
  }

  // ─────────────────────────────── signs, clicks, strokes
  /** The hand sign that goes with a cue. */
  sign(with_: (hand: Limb) => Task): void {
    const { c, touching } = this;
    // (Getting up from the laptop it is only said.)
    if (!this.limbs || this.carry.holding || this.task || above(c) || (c.mode === 'walk' && this.far)) return;
    this.signing?.return();
    this.signing = with_(c.tool === 'hand' && !touching.lying && !touching.petting ? c.main : c.off);
  }
  /** Presses the clicker and says where that was; the other hand brings it up when it is not the tool in hand. */
  click(out: Vector3): boolean {
    const { c } = this,
      hand = c.tool === 'clicker' ? c.main : c.off;
    this.pressed = PRESS;
    if (c.tool !== 'clicker' && !this.carry.holding && !this.task) this.offUp = 1.5;
    if (!this.limbs) return false;
    // (Heard at once, for the rat learns by it, and there where the hand appears.)
    if (hand.shown) hand.point(POINT.palm, out);
    else corner(c, 0.62, 0.56, out, hand.side);
    return true;
  }
  /** Something is held down on a rat: a moment later the hand strokes it. */
  hold(id: RatId): void {
    this.pet = id;
    this.petAfter = PRESS;
  }
  /** True when that had become a stroke. */
  letGo(): boolean {
    this.pet = null;
    if (!this.touching.petting) return false;
    this.touching.endStroke();
    return true;
  }

  // ─────────────────────────────── right or left
  /** The writing hand is the right one, or the left; reaching into the cage it is the one on whose side the door is, so that the arm hides nothing. */
  choose(anyhow = false): void {
    if (!this.limbs) return;
    const { c } = this,
      w = c as { main: Limb; off: Limb };
    if (w.main && this.bound && !anyhow) return;
    let which = c.state?.settings.leftHanded ? 1 : 0;
    if (w.main && c.mode === 'lean' && c.state.housing.doorOpen) {
      const { x, z, yaw } = c.rig.now,
        dx = WALL - x,
        dz = doorZ - z,
        sure = w.main.shown ? 0.3 : 0.16,
        body = c.tool === 'treat' && this.touching.company ? c.minds().runtimes.get(this.touching.company)?.body : undefined;
      let right = (dx * Math.cos(yaw) - dz * Math.sin(yaw)) / Math.hypot(dx, dz);
      // Straight behind the door the treat comes from the side of its nose, or the arm would lie over the rat.
      if (body) right += 0.7 * smooth(0.22, 0.1, Math.abs(body.pos.z - doorZ)) * (body.fwd.x * Math.cos(yaw) - body.fwd.z * Math.sin(yaw));
      which = right > sure ? 0 : right < -sure || w.main === this.limbs[1] ? 1 : 0;
      // What is held out is seen past the hand for which that view was chosen; one that is in there already stays.
      if (this.touching.offering) which = w.main.inside ? (w.main === this.limbs[1] ? 1 : 0) : c.lean.hand ? (c.lean.hand > 0 ? 0 : 1) : which;
      // (An open hand lies where only one of them may get.)
      if (!this.touching.may(this.limbs[which]!)) which = 1 - which;
    }
    this.use(which);
  }
  private use(which: number): void {
    const w = this.c as { main: Limb; off: Limb },
      m = this.limbs![which]!;
    if (w.main === m) return;
    if (w.main) this.touching.changeHands();
    w.main = m;
    w.off = this.limbs![1 - which]!;
  }
  /** See `Ctx.hand`. */
  take(side: Side | 0, has: PropId | null): void {
    if (side) this.use(side > 0 ? 0 : 1);
    else this.choose(true);
    this.equip(has);
  }
  /** That in the hand that works, nothing in the other. */
  private equip(has: PropId | null): void {
    const { main, off, props } = this.c;
    props.want(main.arm, has);
    props.want(off.arm, null);
    for (const l of [main, off]) this.swap(l);
  }
  private swap(l: Limb): void {
    const { props } = this.c;
    l.errand = props.swap(l.arm, l.shown);
    l.grip = props.grip(l.arm);
  }
  suit(at: Vector3, gets = (l: Limb): boolean => ((TRY.age = 99), this.c.space.reach(at, POINT.palm, UP, 0.1, l.side, TRY))): void {
    const { main, off, mode, state } = this.c;
    if (mode === 'lean' && state.housing.doorOpen && !main.inside && !off.inside && !gets(main) && gets(off)) this.use(this.limbs!.indexOf(off));
  }

  // ─────────────────────────────── every frame
  /** `going`: one is about to walk off; the hands take up nothing new and are drawn back. */
  update(dt: number, going = false): void {
    if (!this.limbs) return;
    const { c, touching, carry, placing } = this;
    // (On the way from the laptop round the cage it would catch there.)
    going ||= c.mode === 'walk' && this.far;
    // The one they hold has left them (one was away for an hour and it is in bed, or it has a new home): then that is over.
    if (this.task && carry.holding && c.state.rats[carry.holding]?.where !== 'hand') this.cancel();
    // Paused in the middle of something: rats and hands hold still together, or the hands would go off without the rat.
    // (The other one still goes down where one goes.)
    if (this.task && !c.state.time.speed) {
      this.stand();
      for (const l of this.limbs)
        if (l.resting) l.update(dt, this.trunk, c.space);
        else l.still(this.trunk);
      carry.ride(dt);
      return;
    }
    if (this.pet && c.input.pressed && !touching.petting && (this.petAfter -= dt) <= 0) {
      const view = c.views().get(this.pet);
      if (view) this.suit(view.backPos(v), l => ((TRY.age = 99), c.space.reach(v, POINT.rests, UP, 0.06, l.side, TRY, null, LYING)));
      touching.beginStroke(this.pet);
      this.pet = null;
    }
    // The thumb stays down until one sees it there.
    if (this.offUp <= 0 || c.off.gap < 0.06) this.pressed = Math.max(0, this.pressed - dt);
    touching.pressing = this.pressed > 0;
    c.props.press(smooth(0, 0.03, this.pressed));
    const signs = !!this.signing && c.tool === 'hand' && !touching.lying && !touching.petting;
    if (this.task) this.work(dt);
    else if (!carry.holding) {
      if (going || (c.mode !== 'walk' && c.mode !== 'sit' && c.mode !== 'lean') || placing.now) touching.stop();
      else if (!signs) touching.update(dt, this.far);
    }
    if (this.signing && (this.task || carry.holding || (!c.main.errand && !c.off.errand && this.signing.next(dt).done))) {
      this.signing.return();
      this.signing = null;
    }
    carry.update(dt);
    placing.update(dt);
    this.clicker(dt, going);
    this.stand();
    c.space.leaf = c.world.doorAt;
    for (const l of this.limbs) {
      this.swap(l);
      l.update(dt, this.trunk, c.space);
    }
    carry.settle(dt);
    c.follow?.();
  }
  /** The arms hang from where the eyes are, but for one who looks down through the roof of the cage: then they stay before its door. */
  private stand(): void {
    const { trunk } = this,
      { stage } = this.c,
      { position, rotation } = stage.camera,
      k = above(this.c);
    trunk.position.copy(position);
    trunk.rotation.set(rotation.x, rotation.y, 0, 'YXZ');
    if (k) {
      trunk.position.lerp(v.set(WALL + 0.45, CAGE.y + 0.62, doorZ + 0.1), k);
      trunk.rotation.x *= 1 - k;
      trunk.rotation.y += wrap(Math.PI / 2 - rotation.y) * k;
    }
    trunk.updateMatrixWorld();
  }
  private work(dt: number): void {
    // No hand flies ahead of the one it belongs to.
    if ((this.fresh &&= this.far)) return;
    // First what it holds is put away.
    if (this.c.main.errand || !this.task!.next(dt).done) return;
    const { then } = this;
    this.task = this.then = null;
    this.changed();
    then?.();
  }
  /** Any time, whatever is in the hand: the other one brings the clicker up, presses, and goes again. */
  private clicker(dt: number, going: boolean): void {
    const { c } = this,
      o = c.off;
    if (this.offUp <= 0) return c.props.want(o.arm, null);
    if (going || this.signing || this.carry.holding) {
      this.offUp = 0;
      return o.rest();
    }
    this.offUp -= dt;
    if (this.offUp <= 0 || c.tool === 'clicker' || above(c)) {
      this.offUp = 0;
      o.rest();
      return;
    }
    o.pose = this.pressed > 0 ? 'clickerDown' : 'clicker';
    o.nimble = 38;
    o.haste = 16;
    o.top = 3;
    c.props.want(o.arm, 'clicker');
    corner(c, 0.62, 0.56, v, o.side);
    level(c, -0.32 * o.side, 0.22, 1, f);
    o.to(v, POINT.pinch, f, UP);
    o.carried = true;
  }
}
