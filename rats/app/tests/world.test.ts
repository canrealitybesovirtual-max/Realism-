import { BoxGeometry, Group, InstancedMesh, Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import type { Affordance, Bus, Events, GameState, ItemKind, MazeRun, NavHit, Rat, SoundEvent, World } from '../src/core/types';
import { CAGE, CAPACITY, D, MAZE, MAZE_X0, MAZE_Z0, cageFloor, cageTop } from '../src/world/kinds';
import { halfOf, planDivider, type Share } from '../src/world/divide';
import { Webbing } from '../src/world/look/webbing';
import { createWorld, type WorldExtras } from '../src/world/world';
import { item, map } from './worldkit';

const PARTS = ['tray', 'handle', 'clips'];
/** Stands in for cage.glb: the same part names, plain boxes. */
const fakeCage = async (): Promise<Group> => {
  const g = new Group();
  for (const n of PARTS) {
    const m = new Mesh(new BoxGeometry(0.02, 0.02, 0.02));
    m.name = n;
    g.add(m);
  }
  return g;
};

interface Kit {
  w: World & WorldExtras;
  s: GameState;
  heard: SoundEvent['id'][];
  bus: Bus;
  offer(kind: Affordance['kind'], id?: string): Affordance;
}
async function make(change?: (s: GameState) => void): Promise<Kit> {
  const s = newGame(5),
    bus = makeBus(),
    heard: SoundEvent['id'][] = [];
  bus.on('sound', e => {
    heard.push(e.id);
  });
  change?.(s);
  const w = await createWorld({ map, bus, rng: makeRng(5), loadModel: fakeCage });
  w.sync(s);
  return {
    w,
    s,
    heard,
    bus,
    offer: (kind, id) => {
      const a = w.affordances('cage').find(q => q.kind === kind && (!id || q.itemId === id));
      if (!a) throw new Error(`nothing offers ${kind}`);
      return a;
    },
  };
}
const byKind = (s: GameState, k: ItemKind) => s.items.find(i => i.kind === k)!;
const run = (k: Kit, seconds: number): void => {
  for (let i = 0; i < seconds * 30; i++) k.w.update(1 / 30, k.s);
};

describe('using things', () => {
  it('food and water run down by what was taken, never below nothing', async () => {
    const k = await make(),
      bowl = byKind(k.s, 'foodBowl'),
      bottle = byKind(k.s, 'waterBottle'),
      food = k.offer('food', bowl.id),
      drink = k.offer('water', bottle.id);
    let ate = 0,
      drank = 0;
    const f0 = bowl.amount,
      b0 = bottle.amount;
    for (let i = 0; i < 600; i++) {
      ate += k.w.use(food, 'r', 0.1, k.s);
      drank += k.w.use(drink, 'r', 0.1, k.s);
    }
    expect(ate).toBeGreaterThan(0.8);
    expect(ate).toBeLessThan(1.5);
    expect(drank).toBeGreaterThan(1.4);
    expect(drank).toBeLessThan(2.5);
    expect(bowl.amount).toBeCloseTo(f0 - ate, 6);
    expect(bottle.amount).toBeCloseTo(b0 - drank, 6);
    expect(k.heard).toContain('bottle');
    bowl.amount = 0.01;
    expect(k.w.use(food, 'r', 60, k.s)).toBeCloseTo(0.01, 9);
    expect(k.w.use(food, 'r', 1, k.s)).toBe(0);
    expect(bowl.amount).toBe(0);
  });
  it('wheel follows the runner, coasts to a stop and holds the rat on its rim', async () => {
    const k = await make(),
      wheel = byKind(k.s, 'wheel'),
      p = new Vector3(),
      f = new Vector3(),
      u = new Vector3();
    for (let i = 0; i < 60; i++) {
      k.w.setWheelSpeed(wheel.id, 1.1);
      k.w.update(1 / 30, k.s);
    }
    k.w.wheelPose(wheel.id, p, f, u);
    const hub = new Vector3(wheel.x, wheel.y + D.wheel.hub, wheel.z);
    expect(p.distanceTo(hub)).toBeCloseTo(D.wheel.r - 0.003, 3);
    expect(f.length()).toBeCloseTo(1, 6);
    expect(Math.abs(f.dot(u))).toBeLessThan(1e-6);
    expect(p.y).toBeLessThan(hub.y);
    expect(u.dot(hub.clone().sub(p))).toBeGreaterThan(0);
    expect(k.heard.filter(h => h === 'wheel').length).toBeGreaterThan(5);
    run(k, 8);
    k.heard.length = 0;
    run(k, 1);
    expect(k.heard).not.toContain('wheel');
  });
  it('lever pays once per press and has to come up again', async () => {
    const k = await make(s => {
        item(s, 'lever', 'cage', -2.5, 0.83, CAGE.z + 0.05);
      }),
      a = k.offer('lever');
    let n = 0;
    for (let i = 0; i < 30; i++) {
      n += k.w.use(a, 'r', 1 / 30, k.s);
      k.w.update(1 / 30, k.s);
    }
    expect(n).toBe(1);
    run(k, 1);
    expect(k.w.use(a, 'r', 1 / 30, k.s)).toBe(1);
    expect(k.heard.filter(h => h === 'lever')).toHaveLength(2);
  });
  it('digging hollows the bedding where the rats walk on it, cleaning puts it back', async () => {
    const k = await make(),
      a = k.w.affordances('cage').find(q => q.kind === 'dig' && !q.itemId)!,
      hit: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'floor' },
      height = (): number => {
        k.w.project(a.pos, 'cage', hit);
        return hit.pos.y;
      },
      field = k.w.materials.u.uDug.value.image.data as unknown as Uint16Array;
    run(k, 0.1);
    const flat = height(),
      was = [...field];
    for (let i = 0; i < 200; i++) k.w.use(a, 'r', 0.1, k.s);
    run(k, 0.1);
    expect(field.some((v, i) => v !== was[i])).toBe(true);
    expect(Math.abs(height() - flat)).toBeGreaterThan(0.002);
    k.s.housing.beddingClean = 0.2;
    run(k, 0.1);
    k.s.housing.beddingClean = 1;
    // (It slumps back, it does not jump.)
    const dug = height();
    run(k, 0.05);
    expect(Math.abs(height() - dug)).toBeLessThan(0.3 * Math.abs(dug - flat));
    run(k, 2.5);
    expect([...field]).toEqual(was);
    expect(height()).toBeCloseTo(flat, 6);
  });
  it('where a thing is lifted off, the bedding slumps in and the dark under it goes; neither jumps', async () => {
    const k = await make(),
      { uDug, uShade } = k.w.materials.u,
      field = (k.w as unknown as { m: { bedding: { field: Float32Array } } }).m.bedding.field,
      dark = uShade.value.image.data as unknown as Uint8Array;
    run(k, 0.5);
    const lay = Float32Array.from(field),
      fell = Float32Array.from(field),
      shade = Uint8Array.from(dark),
      most = { slump: 0, shade: 0 },
      drawn = uDug.value.version;
    k.w.take(byKind(k.s, 'tunnel').id, k.s);
    for (let n = 0; n < 60; n++) {
      run(k, 1 / 30);
      field.forEach((y, i) => (most.slump = Math.max(most.slump, Math.abs(y - fell[i]!))));
      dark.forEach((y, i) => (most.shade = Math.max(most.shade, Math.abs(y - shade[i]!))));
      fell.set(field);
      shade.set(dark);
    }
    expect(Math.max(...field.map((y, i) => Math.abs(y - lay[i]!)))).toBeGreaterThan(0.008);
    expect(most.slump).toBeLessThan(0.0035);
    expect(most.shade).toBeGreaterThan(2);
    expect(most.shade).toBeLessThan(50);
    expect(uDug.value.version).toBeGreaterThan(drawn);
  });
  it('chewing wears the block; treats and nesting are taken away', async () => {
    const k = await make(),
      block = byKind(k.s, 'chewBlock'),
      w0 = block.wear;
    for (let i = 0; i < 100; i++) k.w.use(k.offer('chew', block.id), 'r', 1, k.s);
    expect(block.wear).toBeCloseTo(w0 + 100 / 9000, 5);
    const n0 = k.s.items.length,
      spot = new Vector3(-2.5, cageFloor(k.s.housing), CAGE.z + 0.05),
      t = k.w.spawn('treat', 'cage', spot, k.s);
    expect(k.s.items.length).toBe(n0 + 1);
    expect(k.w.use(k.offer('treat', t.id), 'r', 1, k.s)).toBeGreaterThan(0);
    expect(k.s.items.includes(t)).toBe(false);
    const pile = k.w.spawn('nesting', 'cage', spot, k.s);
    expect(k.w.spawn('nesting', 'cage', spot, k.s)).toBe(pile);
    expect(pile.amount).toBe(3);
    expect(k.w.use(k.offer('nesting', pile.id), 'r', 1, k.s)).toBe(1.5);
  });
  it('a nudged ball rolls, stays in the cage and comes to rest', async () => {
    const k = await make(s => {
        item(s, 'ball', 'cage', -2.5, 0.83, CAGE.z + 0.05);
      }),
      ball = byKind(k.s, 'ball');
    let far = 0;
    for (let n = 0; n < 40; n++) {
      const x = ball.x,
        z = ball.z;
      k.w.use(k.offer('play', ball.id), 'r', 0.1, k.s);
      run(k, 1.2);
      far = Math.max(far, Math.hypot(ball.x - x, ball.z - z));
      expect(ball.x).toBeGreaterThan(CAGE.x0);
      expect(ball.x).toBeLessThan(CAGE.x1);
      expect(ball.z).toBeGreaterThan(CAGE.z0);
      expect(ball.z).toBeLessThan(CAGE.z1);
      expect(ball.y).toBeGreaterThan(CAGE.y);
    }
    expect(far).toBeGreaterThan(0.03);
    const x = ball.x;
    run(k, 2);
    expect(ball.x).toBe(x);
  });
});

describe('picture', () => {
  it('door eases open and the bars hide nothing from the pointer', async () => {
    const k = await make(),
      door = k.w.root.getObjectByName('cage_door')!,
      shut = door.rotation.y,
      D0 = CAGE.door,
      mid = new Vector3(CAGE.x1, (D0.y0 + D0.y1) / 2, (D0.z0 + D0.z1) / 2),
      ray = new Raycaster(mid.clone().add(new Vector3(0.6, 0, 0)), new Vector3(-1, 0, 0));
    expect(k.w.pick(ray)?.kind).toBe('door');
    k.w.setDoor(true, k.s);
    expect(k.s.housing.doorOpen).toBe(true);
    expect(k.heard).toContain('door');
    run(k, 0.2);
    const part = shut - door.rotation.y;
    run(k, 3);
    const full = shut - door.rotation.y;
    expect(part).toBeGreaterThan(0);
    expect(part).toBeLessThan(full);
    expect(full).toBeCloseTo(CAGE.door.swing, 2);
    expect(k.w.pick(ray)?.kind).not.toBe('door');
  });
  it('picks items by their body, the cage where there is nothing, and nothing beside it', async () => {
    const k = await make(),
      at = (x: number, y: number, z: number) => k.w.pick(new Raycaster(new Vector3(x, 3, z), new Vector3(0, y, 0)));
    for (const i of k.s.items)
      if (i.kind === 'wheel' || i.kind === 'nestBox' || i.kind === 'foodBowl') {
        const h = at(i.x, -1, i.z);
        expect(h?.kind).toBe('item');
        expect(h!.point.y).toBeGreaterThan(CAGE.y);
      }
    expect(k.w.pick(new Raycaster(new Vector3(-2, 3, 3), new Vector3(0, -1, 0)))).toBeNull();
  });
  it('a furnished cage stays a handful of draws and nothing is rebuilt while nothing changes', async () => {
    const k = await make(s => {
        for (const [q, x, z] of [
          ['ball', -2.4, 0.05],
          ['treat', -2.5, 0.15],
          ['shelf', CAGE.x0, -0.15],
          ['rope', -2.45, -0.03],
        ] as const)
          item(s, q, 'cage', x, 0.95, CAGE.z + z);
      }),
      draws = (): number => {
        let n = 0;
        k.w.root.traverse(o => {
          if ((o as Mesh).isMesh && o.visible && (!(o as InstancedMesh).isInstancedMesh || (o as InstancedMesh).count)) n++;
        });
        return n;
      };
    expect(draws()).toBeLessThan(25);
    const v = k.w.version,
      same = new Set<unknown>();
    k.w.root.traverse(o => same.add(o));
    for (let i = 0; i < 50; i++) {
      k.w.sync(k.s);
      k.w.update(1 / 30, k.s);
    }
    expect(k.w.version).toBe(v);
    k.w.root.traverse(o => expect(same.has(o)).toBe(true));
    const tris = (): number => {
        let n = 0;
        k.w.root.traverse(o => {
          const g = (o as Mesh).geometry;
          if (g) n += (Math.min(g.index?.count ?? 0, g.drawRange.count) / 3) * ((o as InstancedMesh).count ?? 1);
        });
        return n;
      },
      high = tris();
    k.w.setQuality('low');
    k.w.update(1 / 30, k.s);
    expect(tris()).toBeLessThan(high * 0.72);
    expect(draws()).toBeLessThan(25);
    k.w.setQuality('high');
    expect(Math.abs(tris() - high)).toBeLessThan(high * 0.02);
    k.w.dispose();
  });
  it('hangs a rope from the new roof when the cage is built up', async () => {
    const k = await make(),
      rope = item(k.s, 'rope', 'cage', -2.3, 0.82, 0.3);
    /** Is the cord there at this height? */
    const cord = (y: number): boolean => {
      const ray = new Raycaster(new Vector3(rope.x + 0.05, y, rope.z), new Vector3(-1, 0, 0), 0, 0.1);
      return ray.intersectObject(k.w.root).length > 0;
    };
    k.w.sync(k.s);
    const roof = cageTop(k.s.housing);
    expect(cord(roof - 0.1)).toBe(true);
    k.s.housing.cage = 'tall';
    k.w.sync(k.s);
    k.w.update(1 / 30, k.s);
    expect(cageTop(k.s.housing)).toBeGreaterThan(roof + 0.3);
    for (const y of [roof - 0.1, roof + 0.1, cageTop(k.s.housing) - 0.1]) expect(cord(y)).toBe(true);
    k.w.dispose();
  });
  it('lays out the maze, draws past runs and clears them', async () => {
    const k = await make(),
      before = k.w.root.children.length;
    k.w.showMaze(true);
    k.w.sync(k.s);
    expect(k.w.root.children.length).toBeGreaterThan(before);
    const p = k.w.path(new Vector3(MAZE_X0 + 0.07, MAZE.y, MAZE_Z0 + 0.07), new Vector3(MAZE_X0 + 1.1, MAZE.y, MAZE_Z0 + 1.1), 'maze', {
      climb: false,
      jump: 0,
      radius: 0.03,
    });
    expect(p).not.toBeNull();
    const n = k.w.root.children.length,
      runs: MazeRun[] = [0, 1].map(b => ({
        ratId: 'r',
        bio: b,
        seconds: 9,
        length: 1,
        errors: 0,
        path: [MAZE_X0, MAZE_Z0, MAZE_X0 + 0.5, MAZE_Z0 + 0.2, MAZE_X0 + 1, MAZE_Z0 + 1],
      }));
    k.w.showRuns(runs);
    expect(k.w.root.children.length).toBe(n + 1);
    k.w.showRuns(runs);
    expect(k.w.root.children.length).toBe(n + 1);
    k.w.showRuns(null);
    expect(k.w.root.children.length).toBe(n);
    k.w.showMaze(false);
    k.w.sync(k.s);
    expect(k.w.root.children.length).toBe(before);
  });
  it('previews where something would come to rest without touching the state', async () => {
    const k = await make(),
      n = JSON.stringify(k.s),
      free = k.w.preview('tunnel', 'cage', new Vector3(-2.5, 0.85, CAGE.z + 0.05), 0.3, k.s);
    expect(JSON.stringify(k.s)).toBe(n);
    if (free) expect(free.x).toBeGreaterThan(CAGE.x0);
    const bottle = k.w.preview('waterBottle', 'cage', new Vector3(-2.24, 0.9, CAGE.z + 0.25), 0, k.s)!;
    expect(bottle).not.toBeNull();
    expect(((bottle.z - CAGE.z0 + 0.002) / 0.012575) % 1).toBeCloseTo(0.5, 3);
    expect(CAPACITY.waterBottle).toBe(250);
    expect(k.w.preview('wheel', 'bed', new Vector3(0, 1, 0), 0, k.s)).toBeNull();
  });
});

describe('sharing out the cage', () => {
  it('refuses to split it while a half would have no water, and uses spares when there are some', () => {
    const s = newGame(5);
    s.economy.stock = {};
    expect(planDivider(s)).toMatch(/neither food nor water/);
    s.economy.stock.waterBottle = 1;
    expect(planDivider(s)).toMatch(/no food/);
    s.economy.stock.foodBowl = 1;
    const plan = planDivider(s) as Share[];
    expect(plan.map(q => q.kind).sort()).toEqual(['foodBowl', 'waterBottle']);
    for (const q of plan) {
      const twin = s.items.find(i => i.kind === q.kind)!;
      expect(q.item).toBeNull();
      expect(halfOf(q.z)).not.toBe(halfOf(twin.z));
    }
    // One already standing in the cage goes over before the cupboard is opened.
    item(s, 'foodBowl', 'cage', -2.4, 0.83, CAGE.z + 0.05);
    expect((planDivider(s) as Share[]).find(q => q.kind === 'foodBowl')!.item?.kind).toBe('foodBowl');
    expect(s.housing.divider).toBe(false);
  });
});

describe('hammock', () => {
  it('its straps give way to a rat on the rim and spring back', async () => {
    const k = await make();
    const { id, x, z, yaw } = byKind(k.s, 'hammock');
    const h = { x, z, yaw, y: cageTop(k.s.housing) - D.hammock.drop };
    const webs = new Webbing(id);
    const P = webs.geometry.attributes.position!;
    const rat = Object.values(k.s.rats)[0]!;
    for (const r in k.s.rats) k.s.rats[r]!.pos = [0, 0, 0];
    rat.weight = 0.3;
    // Lengthwise on the rim, its flank where the strap hangs.
    const u = D.hammock.x / 2 - 0.012;
    const w = D.hammock.z / 2 - 0.05;
    const c = Math.cos(h.yaw);
    const n = Math.sin(h.yaw);
    rat.where = 'cage';
    rat.pos = [h.x + u * c + w * n, h.y - 0.004, h.z - u * n + w * c];
    rat.yaw = h.yaw;
    const inside = (): number => {
      let most = 0;
      for (let i = 0; i < P.count; i++) {
        const y = P.getY(i);
        if (y < 0.022 || y > 0.046) continue;
        const along = Math.min(0.072, Math.max(-0.072, P.getZ(i) - w));
        most = Math.max(most, 0.029 - Math.hypot(P.getX(i) - u, P.getZ(i) - w - along));
      }
      return most;
    };
    expect(inside()).toBeGreaterThan(0.012);
    for (let i = 0; i < 60; i++) webs.yield(h, k.s, 1 / 60);
    expect(inside()).toBeLessThan(0.008);
    rat.pos = [0, 0, 0];
    for (let i = 0; i < 90; i++) webs.yield(h, k.s, 1 / 60);
    const rest = new Webbing(id).geometry.attributes.position!;
    for (let i = 0; i < P.count; i += 7) expect(Math.abs(P.getX(i) - rest.getX(i))).toBeLessThan(0.0008);
  });
});

describe('nest box', () => {
  const settle = (k: Kit): void => run(k, 2);
  it('opens and shuts its lid, tells the minds and keeps rats off a raised roof', async () => {
    const k = await make();
    const box = byKind(k.s, 'nestBox');
    const roof = (): boolean => k.w.affordances('cage').some(a => a.itemId === box.id && a.kind === 'perch');
    expect(roof()).toBe(true);
    const bed = new Vector3(box.x, box.y + 0.02, box.z);
    expect(k.w.cover(bed, 'cage')).toBeGreaterThan(0.85);
    expect(k.w.setLid(box.id, true, k.s)).toBeNull();
    expect(box.lid).toBe(true);
    // Whoever lies in there is out in the open now, and a hand may go to it.
    expect(k.w.cover(bed, 'cage')).toBeLessThan(0.75);
    expect(roof()).toBe(false);
    settle(k);
    expect(k.w.lidOf(box.id)).toBe(1);
    const at = new Vector3();
    const from = new Vector3();
    expect(k.w.nestView(box.id, at, from)).toBe(true);
    expect(from.y).toBeGreaterThan(0.8);
    expect(k.w.setLid(box.id, false, k.s)).toBeNull();
    settle(k);
    expect(k.w.lidOf(box.id)).toBe(0);
    expect('lid' in box).toBe(false);
    expect(roof()).toBe(true);
    expect(k.w.setLid(byKind(k.s, 'wheel').id, true, k.s)).toMatch(/no lid/);
  });
  it('waits for whoever sits on the lid, then lifts it; gives up after a while', async () => {
    const k = await make();
    const box = byKind(k.s, 'nestBox');
    const rat = Object.values(k.s.rats)[0]!;
    const roof = () => k.w.affordances('cage').find(a => a.itemId === box.id && a.kind === 'perch')!;
    const up: Rat['pos'] = [box.x, box.y + D.nest.h, box.z];
    rat.pos = up;
    expect(k.w.setLid(box.id, true, k.s)).toMatch(rat.name);
    expect(roof().capacity).toBe(0);
    run(k, 3);
    expect(box.lid).toBeUndefined();
    rat.pos = [box.x + 0.25, box.y, box.z];
    run(k, 2);
    expect(box.lid).toBe(true);
    expect(k.w.lidOf(box.id)).toBe(1);
    k.w.setLid(box.id, false, k.s);
    run(k, 2);
    rat.pos = up;
    k.w.setLid(box.id, true, k.s);
    run(k, 20);
    rat.pos = [box.x + 0.25, box.y, box.z];
    run(k, 1);
    expect(box.lid).toBeUndefined();
    expect(roof().capacity).toBe(2);
  });
  it('names who should climb down and a free spot to go to; stops waiting when shut', async () => {
    const k = await make();
    const box = byKind(k.s, 'nestBox');
    const rat = Object.values(k.s.rats)[0]!;
    const told: Events['disturb'][] = [];
    k.bus.on('disturb', e => {
      told.push(e);
    });
    rat.pos = [box.x, box.y + D.nest.h, box.z];
    k.w.setLid(box.id, true, k.s);
    const asked = told.at(-1)!.asked!;
    expect(asked.rat).toBe(rat.id);
    const [x, y, z] = asked.to;
    const hit: NavHit = { pos: new Vector3(), normal: new Vector3(), surface: 'floor' };
    expect(k.w.project(new Vector3(x, y, z), 'cage', hit, 0.02)).toBe(true);
    expect(Math.hypot(x - box.x, z - box.z)).toBeLessThan(0.25);
    expect(Math.abs(y - cageFloor(k.s.housing))).toBeLessThan(0.02);
    k.w.setLid(box.id, false, k.s);
    rat.pos = [x, y, z];
    run(k, 2);
    expect(box.lid).toBeUndefined();
  });
});
