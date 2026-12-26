/**
 * Small things the fingers hold: a treat, the clicker, a hand brush, a scoop, a handful of paper.
 * They hang on the hand joint and share the world's materials, so they are lit like everything else.
 */
import { BufferGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, Vector2, Vector3, type Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DETAIL_LAYER } from '../../render/quality';
import { makeRng } from '../../core/rng';
import { at, Bucket, lin } from '../../world/look/bucket';
import type { Materials } from '../../world/look/materials';
import { bunch, treatForm } from '../../world/look/things';
import { POINT } from './limb';
import type { Arm } from './model';
import type { PoseId } from './poses';
import { helping, scoopHandle, scoopTin } from './scoop';

export type PropId = 'treat' | 'clicker' | 'brush' | 'scoop' | 'paper';
/** How the fingers close on each. */
const GRIP: Record<PropId, PoseId> = { treat: 'pinch', clicker: 'clicker', brush: 'grip', scoop: 'grip', paper: 'handful' };
interface Set {
  things: Record<PropId, Group>;
  /** In these fingers now, and what should be. */
  has: PropId | null;
  wants: PropId | null;
  /** That has to be fetched although it is there: an empty scoop, for another helping. */
  again: boolean;
}
/** Depth the clicker's button goes in. */
const PRESS = 0.0021;
/** Middle of the fist, where a handle lies in it; and where a bunch of paper hangs. */
export const FIST = new Vector3(-0.002, -0.034, -0.079);
const PAPER = new Vector3(-0.028, -0.05, -0.098);

export class Props {
  private readonly forms: Record<'treat' | 'clicker' | 'button' | 'handle' | 'bristles' | 'tin' | 'stick' | 'paper', BufferGeometry>;
  private readonly held = new Map<Arm, Set>();
  private readonly buttons: Object3D[] = [];
  /** The pellets in the scoop, and whether some have left it. */
  private readonly inScoop = helping();
  private spilt = false;
  constructor(private readonly m: Materials) {
    this.forms = {
      treat: treatForm(),
      clicker: clickerBody(),
      button: clickerButton(),
      handle: brushHandle(),
      bristles: bristles(),
      tin: scoopTin(),
      stick: scoopHandle(),
      paper: bunch(),
    };
  }

  /** Give an arm its own set, hidden. */
  equip(arm: Arm): void {
    const mk = (parts: [BufferGeometry, 'solid' | 'wood' | 'card'][]): Group => {
      const g = new Group();
      for (const [f, k] of parts) {
        const o = new Mesh(f, this.m[k]);
        o.castShadow = o.receiveShadow = true;
        g.add(o);
      }
      g.visible = false;
      g.traverse(o => o.layers.set(DETAIL_LAYER));
      arm.palm.add(g);
      return g;
    };
    const treat = mk([[this.forms.treat, 'solid']]),
      clicker = mk([
        [this.forms.clicker, 'solid'],
        [this.forms.button, 'solid'],
      ]),
      brush = mk([
        [this.forms.handle, 'wood'],
        [this.forms.bristles, 'solid'],
      ]),
      scoop = mk([
        [this.forms.tin, 'solid'],
        [this.forms.stick, 'wood'],
        [this.inScoop.geometry, 'solid'],
      ]),
      paper = mk([[this.forms.paper, 'card']]);
    treat.position.copy(POINT.pinch);
    treat.rotation.set(0.349, -1.342, -1.414);
    clicker.position.set(-0.0361, -0.0234, -0.0952);
    clicker.rotation.set(1.037, -0.028, -0.225);
    scoop.position.copy(FIST);
    brush.position.copy(FIST);
    brush.rotation.set(0.06, 0.1, 0.1);
    this.buttons.push(clicker.children[1]!);
    this.held.set(arm, { things: { treat, clicker, brush, scoop, paper }, has: null, wants: null, again: false });
  }
  /** That is what these fingers should hold. They fetch it, and put away what they had, where nobody looks: see `swap`. */
  want(arm: Arm, id: PropId | null): void {
    const h = this.held.get(arm)!;
    h.wants = id;
    h.again = id === 'scoop' && h.has === id && this.spilt;
  }
  /** Now, in the picture: it has been given away. */
  show(arm: Arm, id: PropId | null): void {
    const h = this.held.get(arm)!;
    h.has = h.wants = id;
    h.again = false;
    if (id === 'paper') h.things.paper.position.copy(PAPER);
    if (id === 'scoop') this.spill(0);
    for (const k in h.things) h.things[k as PropId].visible = k === id;
  }
  /**
   * Things do not come and go in a hand that is seen: true when it has to go down out of the picture first, to put away what it holds or to fetch something.
   * `up`: it is seen. The same thing is never in both hands.
   */
  swap(arm: Arm, up: boolean): boolean {
    const h = this.held.get(arm)!;
    if (h.has === h.wants && !h.again) return false;
    let other = false;
    if (h.wants) for (const [a, o] of this.held) other ||= a !== arm && a.root.visible && o.has === h.wants;
    if (up || other) return true;
    this.show(arm, h.wants);
    return false;
  }
  /** How the fingers are closed on what they hold, null when that is nothing. */
  grip(arm: Arm): PoseId | null {
    const { has } = this.held.get(arm)!;
    return has && GRIP[has];
  }
  of(arm: Arm, id: PropId): Object3D {
    return this.held.get(arm)!.things[id];
  }
  /** The hand has let go of its paper, which is now this far below it. */
  drop(arm: Arm, by: number): void {
    const { paper } = this.held.get(arm)!.things;
    paper.position.copy(PAPER).applyMatrix4(arm.palm.matrixWorld).y -= by;
    arm.palm.worldToLocal(paper.position);
  }
  /** 0 up .. 1 pushed in. */
  press(k: number): void {
    for (const b of this.buttons) b.position.y = -PRESS * k;
  }
  /** So many of its pellets have left the scoop. */
  spill(n: number): void {
    const { geometry, each } = this.inScoop;
    this.spilt = n > 0;
    geometry.setDrawRange(0, Math.max(0, geometry.index!.count - n * each));
  }
  dispose(): void {
    this.inScoop.geometry.dispose();
    for (const k in this.forms) this.forms[k as 'treat'].dispose();
  }
}

/** A flat pebble of matt plastic, 52 x 14 x 30 mm, with a steel tongue's button let into the top. */
function clickerBody(): BufferGeometry {
  const b = new Bucket(),
    c = lin(0x2f6f78),
    g = new RoundedBoxGeometry(0.05, 0.013, 0.029, 5, 0.0062);
  b.add(g, at(0, 0, 0), { color: c, rough: 0.42 });
  b.add(new CylinderGeometry(0.0098, 0.0104, 0.0016, 28, 1), at(-0.009, 0.0066, 0), { color: lin(0x1d474d), rough: 0.55 });
  // An eye for a wrist loop at the back.
  b.add(new RoundedBoxGeometry(0.006, 0.006, 0.011, 2, 0.0024), at(0.0265, 0, 0), { color: c, rough: 0.42 });
  g.dispose();
  return b.build();
}
function clickerButton(): BufferGeometry {
  const p: Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = (i / 10) * (Math.PI / 2);
    p.push(new Vector2(0.0082 * Math.sin(t), 0.0034 * Math.cos(t)));
  }
  p.push(new Vector2(0.0082, -0.003));
  const g = new LatheGeometry(p.reverse(), 28);
  return new Bucket().add(g, at(-0.009, 0.0068, 0), { color: lin(0xe6a63c), rough: 0.38 }).build();
}

/** Beech dustpan brush: the handle lies in the fist, head and hair reach out past the thumb. */
function brushHandle(): BufferGeometry {
  const b = new Bucket(),
    wood = lin(0xc79a66),
    r = (x: number): number => 0.0088 + 0.0024 * Math.sin((x + 0.06) * 28),
    p: Vector2[] = [new Vector2(0, 0.064)];
  for (let i = 0; i <= 14; i++) {
    const x = 0.064 - (i / 14) * 0.134;
    p.push(new Vector2(i ? r(x) : 0.006, x));
  }
  p.push(new Vector2(0, -0.0705));
  b.add(new LatheGeometry(p.reverse(), 18), at(0, 0, 0, 0, 0, Math.PI / 2), { color: wood, rough: 0.46, grain: 'y' });
  b.add(new RoundedBoxGeometry(0.136, 0.036, 0.017, 4, 0.0078), at(-0.128, 0, 0.001), { color: wood, rough: 0.46, grain: 'x' });
  return b.build();
}
/** Tufts of soft goat hair, a little splayed. */
function bristles(): BufferGeometry {
  const b = new Bucket(),
    rng = makeRng(12),
    dark = lin(0x4d3a2a),
    light = lin(0xb79c78);
  for (let i = 0; i < 17; i++)
    for (let j = 0; j < 5; j++) {
      const x = -0.19 + i * 0.0078,
        y = -0.0135 + j * 0.0067,
        len = 0.036 + rng.range(-0.002, 0.002),
        tuft = new CylinderGeometry(0.0021, 0.0047, len, 6, 3, true),
        P = tuft.attributes.position!,
        sx = (x + 0.128) * 0.13,
        sy = y * 0.32;
      for (let k = 0; k < P.count; k++) {
        const t = 0.5 - P.getY(k) / len;
        P.setX(k, P.getX(k) + (sx + rng.range(-0.0011, 0.0011)) * t);
        P.setZ(k, P.getZ(k) + (sy + rng.range(-0.0011, 0.0011)) * t);
      }
      tuft.computeVertexNormals();
      b.add(tuft, at(x, y, -0.007 - len / 2, 0, Math.PI / 2), {
        color: q => dark.clone().lerp(light, Math.min(1, Math.max(0, 0.5 - q.y / len) * 1.25)),
        rough: 0.85,
        ao: q => 0.45 + 0.55 * Math.min(1, Math.max(0, 0.5 - q.y / len) * 1.6),
      });
      tuft.dispose();
    }
  return b.build();
}
