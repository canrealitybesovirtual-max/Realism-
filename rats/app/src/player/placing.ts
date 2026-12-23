/** Setting something down in the cage or on the maze board: a ghost shows where it will come to rest, soft green where it fits and red where it does not. */
import { BufferGeometry, Color, DoubleSide, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { ItemKind, PlacedItem, Where } from '../core/types';
import type { Placed } from '../world/layout';
import { ballForm, bottleGlass, build, Buckets, hammockCloth, paddle, treatForm, wheelRotor } from '../world/look/things';
import { D } from '../world/kinds';
import { DETAIL_LAYER } from '../render/quality';
import type { Ctx } from './ctx';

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

export class Placing {
  /** What is being placed: a new thing from the cupboard, or one that is moved. */
  now: { kind: ItemKind; variant: number; item: PlacedItem | null; zone: Where } | null = null;
  private yaw = 0;
  private fits = false;
  private readonly at = new Vector3();
  private readonly ghost = new Group();
  private readonly skin: MeshStandardMaterial;
  private shape = '';
  private spot: Placed | null = null;
  private wait = 0;

  constructor(private readonly c: Ctx) {
    this.skin = new MeshStandardMaterial({ transparent: true, opacity: 0.5, roughness: 0.8, side: DoubleSide, depthWrite: false });
    this.ghost.visible = false;
    this.ghost.name = 'ghost';
    c.stage.scene.add(this.ghost);
  }
  dispose(): void {
    this.clear();
    this.skin.dispose();
    this.ghost.removeFromParent();
  }

  begin(kind: ItemKind, variant: number, item: PlacedItem | null, zone: Where): void {
    this.now = { kind, variant, item, zone };
    this.yaw = item?.yaw ?? (kind === 'nestBox' || kind === 'wheel' || kind === 'digBox' ? Math.PI / 2 : 0);
    if (item) this.at.set(item.x, item.y, item.z);
    else this.at.set(-2.5, this.c.space.floor, 0.45);
    this.wait = 0;
  }
  stop(): void {
    this.now = null;
    this.ghost.visible = false;
  }
  turn(steps: number): void {
    this.yaw = (this.yaw + steps * (Math.PI / 4)) % (Math.PI * 2);
    this.wait = 0;
  }

  update(dt: number): void {
    const { c, now } = this;
    if (!now) return;
    const a = c.aim;
    if (a.zone === now.zone && (!c.input.touch || c.input.pressed)) {
      p.copy(a.spot);
      const k = 1 - Math.exp(-dt * 16);
      if (this.at.distanceToSquared(p) > 1e-6) {
        this.at.lerp(p, k);
        this.wait = Math.min(this.wait, 0.05);
      }
    }
    // Settling is a search; ten times a second is plenty for the eye.
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.4;
      this.spot = c.world.preview(now.kind, now.zone, this.at, this.yaw, c.state, now.variant, now.item?.id ?? null);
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
    this.skin.opacity = 0.56 + 0.08 * Math.sin(c.clock * 4);
  }

  /** Puts it there; a sentence when that is not possible. */
  confirm(): string | null {
    const { c, now, spot } = this;
    if (!now) return null;
    if (!spot || !this.fits) return `The ${ITEM_NAME[now.kind]} does not fit there.`;
    const why = now.item
      ? c.commands.move(now.item.id, spot.x, spot.y, spot.z, spot.yaw)
      : c.commands.place(now.kind, now.zone, spot.x, spot.y, spot.z, spot.yaw, now.variant);
    if (!why) {
      c.bus.emit('sound', { id: 'land', pos: [spot.x, spot.y, spot.z], gain: 0.5, pitch: 0.8, surface: 'bedding' });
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
    else if (s.kind === 'hammock') forms.push(hammockCloth((u, w) => D.hammock.sag * 0.35 * 16 * u * (1 - u) * w * (1 - w), 1));
    else if (s.kind === 'waterBottle') forms.push(bottleGlass());
    else if (s.kind === 'lever') forms.push(paddle().translate(0, D.lever.paddleY, D.lever.z / 2));
    else if (s.kind === 'ball') forms.push(ballForm().translate(0, D.ball.r, 0));
    else if (s.kind === 'treat') forms.push(treatForm());
    for (const g of forms) {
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
