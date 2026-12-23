/**
 * Small things the fingers hold: a treat, the clicker, a hand brush.
 * They hang on the hand joint and share the world's materials, so they are lit like everything else.
 */
import { BufferGeometry, CylinderGeometry, Group, LatheGeometry, Mesh, Vector2, type Object3D } from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { DETAIL_LAYER } from '../../render/quality';
import { makeRng } from '../../core/rng';
import { at, Bucket, lin } from '../../world/look/bucket';
import type { Materials } from '../../world/look/materials';
import { treatForm } from '../../world/look/things';
import { POINT } from './limb';
import type { Arm } from './model';

export type PropId = 'treat' | 'clicker' | 'brush';
/** Depth the clicker's button goes in. */
const PRESS = 0.0021;

export class Props {
  private readonly forms: Record<'treat' | 'clicker' | 'button' | 'handle' | 'bristles', BufferGeometry>;
  private readonly held = new Map<Arm, Record<PropId, Group>>();
  private readonly buttons: Object3D[] = [];
  constructor(private readonly m: Materials) {
    this.forms = { treat: treatForm(), clicker: clickerBody(), button: clickerButton(), handle: brushHandle(), bristles: bristles() };
  }

  /** Give an arm its own set, hidden. */
  equip(arm: Arm): void {
    const mk = (parts: [BufferGeometry, 'solid' | 'wood'][]): Group => {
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
      ]);
    treat.position.copy(POINT.pinch);
    treat.rotation.set(0.349, -1.342, -1.414);
    treat.scale.setScalar(1.5);
    clicker.position.set(-0.0361, -0.0234, -0.0952);
    clicker.rotation.set(1.037, -0.028, -0.225);
    brush.position.set(-0.002, -0.034, -0.079);
    brush.rotation.set(0.06, 0.1, 0.1);
    this.buttons.push(clicker.children[1]!);
    this.held.set(arm, { treat, clicker, brush });
  }
  show(arm: Arm, id: PropId | null): void {
    const h = this.held.get(arm)!;
    for (const k in h) h[k as PropId].visible = k === id;
  }
  /** 0 up .. 1 pushed in. */
  press(k: number): void {
    for (const b of this.buttons) b.position.y = -PRESS * k;
  }
  dispose(): void {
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
