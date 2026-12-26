/** Moving something in the cage: a ghost shows where it will come to rest, soft green where it fits and red where it does not. */
import { BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { ItemKind, PlacedItem, SurfaceKind, Where } from '../core/types';
import type { Placed } from '../world/layout';
import { ballForm, bottleGlass, build, Buckets, hammockCloth, paddle, treatForm, wheelRotor } from '../world/look/things';
import { D } from '../world/kinds';
import { DETAIL_LAYER } from '../render/quality';
import { sound, surfaceAt, type Ctx } from './ctx';
import type { Shift } from './shifting';

export const ITEM_NAME: Record<ItemKind, string> = {
  foodBowl: 'food bowl',
  waterBottle: 'water bottle',
  wheel: 'wheel',
  tunnel: 'tunnel',
  hammock: 'hammock',
  nestBox: 'nest box',
  chewBlock: 'chew block',
  digBox: 'dig box',
  shelf: 'shelf',
  ramp: 'ramp',
  rope: 'rope',
  lever: 'treat lever',
  gap: 'gap jump',
  mazeWall: 'maze wall',
  mazeGoal: 'maze goal',
  mazeStart: 'maze start',
  ball: 'ball',
  treat: 'treat',
  nesting: 'nesting paper',
};
const FITS = new Color(0.42, 0.78, 0.5),
  NOT = new Color(0.95, 0.32, 0.24),
  p = new Vector3();

/** These hang on the bars; everything else stands on what is there. */
const HANGS: ReadonlySet<ItemKind> = new Set(['waterBottle', 'hammock', 'rope', 'shelf']);
export const standsOn = (c: Ctx, kind: ItemKind, zone: Where, at: Vector3): SurfaceKind => (HANGS.has(kind) ? 'wire' : surfaceAt(c, at, zone));

export class Placing {
  /** What is being moved. */
  now: PlacedItem | null = null;
  private yaw = 0;
  private fits = false;
  private readonly at = new Vector3();
  private readonly ghost = new Group();
  private readonly skin: MeshStandardMaterial;
  private shape = '';
  private spot: Placed | null = null;
  private wait = 0;
  /** A hand is bringing it there: the ghost keeps its place until it arrives. */
  coming: Shift | null = null;

  constructor(private readonly c: Ctx) {
    this.skin = new MeshStandardMaterial({ transparent: true, opacity: 0.5, roughness: 0.8, side: DoubleSide, depthWrite: false });
    this.ghost.visible = false;
    // Until something is moved a ball stands in for it, so that the shaders are there by then.
    this.shapes([ballForm()]);
    this.ghost.name = 'ghost';
    c.stage.scene.add(this.ghost);
  }
  dispose(): void {
    this.clear();
    this.skin.dispose();
    this.ghost.removeFromParent();
  }

  begin(item: PlacedItem): void {
    this.now = item;
    this.yaw = item.yaw;
    this.at.set(item.x, item.y, item.z);
    this.wait = 0;
  }
  stop(): void {
    this.now = this.coming = null;
    this.ghost.visible = false;
  }
  /** It goes back to the cupboard: nothing shows where it would stand. */
  leave(): void {
    this.spot = null;
    this.ghost.visible = false;
  }
  turn(steps: number): void {
    if (this.coming) return;
    this.yaw = (this.yaw + steps * (Math.PI / 4)) % (Math.PI * 2);
    this.wait = 0;
  }

  update(dt: number): void {
    const { c, now, coming } = this;
    if (!now) return;
    const a = c.aim;
    if (!coming && a.zone === now.zone && (!c.input.touch || c.input.pressed)) {
      p.copy(a.spot);
      const k = 1 - Math.exp(-dt * 16);
      if (this.at.distanceToSquared(p) > 1e-6) {
        this.at.lerp(p, k);
        this.wait = Math.min(this.wait, 0.05);
      }
    }
    // Settling is a search; ten times a second is plenty for the eye.
    if (!coming && (this.wait -= dt) <= 0) {
      this.wait = 0.4;
      this.spot = c.world.preview(now.kind, now.zone, this.at, this.yaw, c.state, now.variant, now.id);
      this.fits = !!this.spot && Math.hypot(this.spot.x - this.at.x, this.spot.z - this.at.z) < 0.2;
      if (this.spot) this.model(this.spot);
    }
    const s = this.spot,
      g = this.ghost,
      k = 1 - Math.exp(-dt * 14);
    g.visible = !!s;
    if (s) {
      p.set(s.x, s.y, s.z);
      if (g.position.distanceTo(p) > 0.5) {
        g.position.copy(p);
        g.rotation.y = s.yaw;
      } else {
        g.position.lerp(p, k);
        let d = s.yaw - g.rotation.y;
        d = Math.atan2(Math.sin(d), Math.cos(d));
        g.rotation.y += d * k;
      }
    }
    this.skin.color.lerp(this.fits ? FITS : NOT, k);
    this.skin.opacity = (0.56 + 0.08 * Math.sin(c.clock * 4)) * (coming ? Math.min(1, coming.left / 0.12) : 1);
  }

  /** Where it is to go, or why it cannot. */
  get goal(): Placed | string {
    const { c, now, spot } = this;
    if (!now || !spot || !this.fits) return `The ${now ? ITEM_NAME[now.kind] : 'thing'} does not fit there.`;
    return c.commands.check(now.id, spot) ?? spot;
  }
  /** Puts it there at once; a sentence when that is not possible. */
  confirm(): string | null {
    const { c, now, goal: spot } = this;
    if (!now) return null;
    if (typeof spot === 'string') return spot;
    // (Asked before it stands there, or it would be heard standing on itself.)
    const under = standsOn(c, now.kind, now.zone, p.set(spot.x, spot.y, spot.z)),
      why = c.commands.move(now.id, spot.x, spot.y, spot.z, spot.yaw);
    if (!why) {
      sound(c, 'place', p.set(spot.x, spot.y, spot.z), 0.6, under);
      this.stop();
    }
    return why;
  }

  /** The thing's own shape, built once and rebuilt only when its height to hang from or to lean on changes. */
  private model(s: Placed): void {
    const key = `${s.kind}|${s.item.variant}|${(s.top - s.y).toFixed(2)}|${s.rise.toFixed(2)}`;
    if (key === this.shape) return;
    this.clear();
    this.shape = key;
    const B = new Buckets(),
      forms: BufferGeometry[] = [];
    build({ ...s, x: 0, y: 0, z: 0, yaw: 0, top: s.top - s.y, boxes: [], keep: [] }, B);
    for (const b of [B.wood, B.solid, B.fabric, B.card]) if (!b.empty) forms.push(b.build());
    if (s.kind === 'wheel') forms.push(wheelRotor().translate(0, D.wheel.hub, 0));
    else if (s.kind === 'hammock') forms.push(hammockCloth(1));
    else if (s.kind === 'waterBottle') forms.push(bottleGlass());
    else if (s.kind === 'lever') forms.push(paddle().translate(0, D.lever.paddleY, D.lever.z / 2));
    else if (s.kind === 'ball') forms.push(ballForm().translate(0, D.ball.r, 0));
    else if (s.kind === 'treat') forms.push(treatForm());
    this.shapes(forms);
  }
  private shapes(forms: readonly BufferGeometry[]): void {
    for (const g of forms) {
      g.morphAttributes = {}; // (no hammock sags here, and one that could would want shaders of its own)
      const m = new Mesh(g, this.skin);
      m.renderOrder = 7;
      m.layers.set(DETAIL_LAYER);
      this.ghost.add(m);
    }
  }
  private clear(): void {
    for (const o of [...this.ghost.children]) {
      (o as Mesh).geometry.dispose();
      this.ghost.remove(o);
    }
    this.shape = '';
  }
}
