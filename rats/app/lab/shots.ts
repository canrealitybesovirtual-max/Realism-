/** What happens in every shot of the trailer: who is there, what they are asked to do, and when the camera may begin (tools/film.mjs, lab/film.ts). */
import type { Script } from '../src/mind/agent';
import { drink } from '../src/mind/daily';
import { wheel } from '../src/mind/pastimes';
import { meetHand } from '../src/mind/trust';
import { CAGE, MAZE, MAZE_X0, MAZE_Z0 } from '../src/world/kinds';
import { Vector3 } from 'three';
import { makeRng } from '../src/core/rng';
import { COAT, type Doing, type Film, type NewOne, type Play } from './film';

/** The household of the film: an agouti berkshire, her black hooded sister, a fawn hooded dumbo and a blue one. */
const FAMILY: NewOne[] = [
  { name: 'Hazel', coat: COAT.agouti, days: 160, at: [-2.45, 0.12] },
  { name: 'Domino', coat: COAT.blackHooded, days: 160, at: [-2.5, -0.1] },
  { name: 'Biscuit', coat: COAT.fawnHooded, days: 130, at: [-2.4, 0.3] },
  { name: 'Slate', coat: COAT.blueBerkshire, days: 140, at: [-2.6, 0.2] },
];
/** Those of them who are in the picture; the others are somewhere it does not show. */
function cast(f: Film, ...names: string[]): void {
  f.empty();
  for (const o of FAMILY) if (!names.length || names.includes(o.name)) f.add({ trust: 0.92, ...o });
  f.friends();
  f.run(0.2);
}
const on = (id: Doing[0], how?: Doing[2]): Doing[] => [[id, 999, how]];
/** The game's own way of holding still while one of them is attended to. */
function lean(f: Film, open: boolean): void {
  f.g.player.enter('lean');
  f.run(2.5);
  if (open) f.press('Open the door');
  f.run(2);
}
/** A maze with one way from any place to any other, laid out of the walls from the shop. */
function maze(f: Film, seed: number): void {
  const { n, cell, y } = MAZE,
    rng = makeRng(seed),
    open = new Set<string>(),
    seen = new Set([0]),
    way = [0];
  while (way.length) {
    const c = way.at(-1)!,
      i = c % n,
      j = Math.floor(c / n),
      next = [i + 1 < n && c + 1, i > 0 && c - 1, j + 1 < n && c + n, j > 0 && c - n].filter((d): d is number => d !== false && !seen.has(d));
    if (!next.length) {
      way.pop();
      continue;
    }
    const d = next[Math.floor(rng() * next.length)]!;
    open.add(`${Math.min(c, d)} ${Math.max(c, d)}`);
    seen.add(d);
    way.push(d);
  }
  const at = (i: number, j: number): [number, number] => [MAZE_X0 + i * cell, MAZE_Z0 + j * cell],
    put = (kind: 'mazeWall' | 'mazeStart' | 'mazeGoal', [x, z]: [number, number], yaw = 0): void => void f.put(kind, x, z, yaw, { zone: 'maze', y });
  for (let c = 0; c < n * n; c++) {
    const i = c % n,
      j = Math.floor(c / n);
    if (i + 1 < n && !open.has(`${c} ${c + 1}`)) put('mazeWall', at(i + 1, j + 0.5), Math.PI / 2);
    if (j + 1 < n && !open.has(`${c} ${c + n}`)) put('mazeWall', at(i + 0.5, j + 1));
  }
  put('mazeStart', at(0.5, 0.5));
  put('mazeGoal', at(n - 0.5, n - 0.5));
}

export const SHOTS: Record<string, Play> = {
  // ─── the light goes
  garden: { before: f => SHOTS.heap!.before!(f) },
  lastlight: {
    before(f) {
      cast(f);
      f.seat('Biscuit', -2.4, 0.3, 2.4, on('sleepCurl', { power: 0.1 }));
      f.seat('Hazel', -2.36, -0.2, 1.3, on('rest', { power: 0.2 }));
      f.seat('Domino', -2.47, -0.24, 0.6, on('sleepPile', { power: 0.1 }));
      f.seat('Slate', -2.735, -0.35, 1.57, on('sleepCurl', { power: 0.1 }), { y: CAGE.y + 0.03 });
      f.run(4);
    },
  },
  lamp: {
    before(f) {
      cast(f);
      f.seat('Hazel', -2.36, -0.2, 1.3, [['rest', 4.2, { power: 0.2 }], ...on('sniff', { power: 0.6 })]);
      f.seat('Domino', -2.47, -0.24, 0.6, on('sleepPile', { power: 0.1 }));
      f.run(1);
    },
    cues: [[2.8333, f => f.g.commands.setLamp('pendant', true)]],
  },
  // ─── they wake
  nose: {
    before(f) {
      cast(f, 'Domino');
      f.seat('Domino', -2.735, -0.35, 1.57, on('peek', { power: 0.5 }), { y: CAGE.y + 0.03 });
      f.run(2);
    },
    cues: [
      [
        0.7,
        f =>
          f.tell('Domino', 'film', function* (a): Script {
            yield* a.go(new Vector3(-2.53, CAGE.y, -0.3), { gait: 'creep' });
            yield* a.pose('sniff', 4, { power: 0.9 });
          }),
      ],
    ],
  },
  yawn: {
    before(f) {
      cast(f, 'Biscuit', 'Hazel');
      f.seat('Hazel', -2.66, 0.12, 1.5, on('groomFace', { power: 0.6 }));
      f.seat('Biscuit', -2.38, 0.0, 0.7, on('rest', { power: 0.2 }));
      f.run(3);
    },
    cues: [
      [
        0.25,
        f =>
          f.seat('Biscuit', -2.38, 0.0, 0.7, [
            ['yawn', 1.8],
            ['stretch', 2.4],
          ]),
      ],
    ],
  },
  eat: {
    before(f) {
      cast(f, 'Hazel');
      f.seat('Hazel', -2.42, 0.07, 2.7, on('eat', { holding: 'pellet', power: 0.75 }));
      f.run(5);
    },
  },
  drink: {
    before(f) {
      cast(f, 'Biscuit');
      f.seat('Biscuit', -2.42, 0.25, 0, on('rest'));
      f.run(0.5);
      f.tell('Biscuit', 'drink', a => {
        a.needs.thirst = 0.95;
        return drink(a);
      });
    },
    ready: f => f.who('Biscuit').act.id === 'drink' && f.who('Biscuit').act.t > 0.8,
  },
  wash: {
    before(f) {
      cast(f, 'Slate', 'Domino');
      f.seat('Slate', -2.66, 0.12, 1.5, on('groomFace', { power: 0.75 }));
      f.tell('Domino', 'wheel', a => {
        a.needs.play = 1;
        return wheel(a);
      });
    },
    ready: f => f.who('Domino').act.id === 'wheel' && f.who('Domino').act.t > 3,
  },
  wheel: {
    before(f) {
      cast(f, 'Domino');
      f.tell('Domino', 'wheel', a => {
        a.needs.play = 1;
        return wheel(a);
      });
    },
    ready: f => f.who('Domino').act.id === 'wheel' && f.who('Domino').act.t > 5,
  },
  friends: {
    before(f) {
      cast(f, 'Hazel', 'Biscuit');
      f.seat('Biscuit', -2.42, 0.05, 1.45, on('groomed', { power: 0.4, side: 1, partner: f.who('Hazel').id }));
      const b = f.who('Biscuit').body,
        // At the shoulder, across her body, on her right (as `beside` in src/mind/social.ts).
        right = new Vector3().crossVectors(b.fwd, b.up),
        neck = b.pos.clone().addScaledVector(b.fwd, 0.045),
        p = neck.clone().addScaledVector(right, 0.112).addScaledVector(b.fwd, 0.012);
      f.seat('Hazel', p.x, p.z, Math.atan2(neck.x - p.x, neck.z - p.z), on('allogroom', { power: 0.7, side: -1, partner: f.who('Biscuit').id }));
      f.run(3);
    },
  },
  climb: {
    before(f) {
      cast(f, 'Slate');
      f.tell('Slate', 'film', function* (a): Script {
        yield* a.visit(f.g.world.affordances('cage').find(o => o.kind === 'climb' && o.pos.x > -2.3 && o.pos.z > 0)!, { climb: true });
        a.set('climb', { power: 0.1, look: new Vector3(-1.4, 1.2, 0.2) });
        yield () => false;
      });
    },
    ready: f => f.who('Slate').act.id === 'climb' && f.who('Slate').body.speed < 0.01 && f.who('Slate').act.t > 0.5,
  },
  nap: {
    before(f) {
      cast(f, 'Biscuit', 'Slate');
      f.seat('Slate', -2.63, -0.02, 0.35, on('sleepPile', { power: 0.1, partner: f.who('Biscuit').id, side: 1 }), { y: 0.98 });
      f.seat('Biscuit', -2.6, 0.06, 2.6, on('sleepPile', { power: 0.1, partner: f.who('Slate').id, side: -1 }), { y: 0.98 });
      f.run(5);
    },
  },
  // ─── a hand
  door: {
    before(f) {
      cast(f);
      f.seat('Hazel', -2.46, 0.05, 1.5, on('sniff', { power: 0.6 }));
      f.seat('Domino', -2.52, 0.27, 1.2, on('groomFace', { power: 0.7 }));
      f.seat('Biscuit', -2.4, 0.34, 2.6, on('eat', { power: 0.7, holding: 'pellet' }));
      f.seat('Slate', -2.62, 0.0, 1.4, on('rest'));
      lean(f, false);
    },
    cues: [
      // (The hand takes the leaf round in its own time; until that is open, a tap would be meant for it.)
      [-0.9, f => void f.press('Open the door')],
      [1.5, f => f.tap(new Vector3(-2.33, CAGE.y + 0.01, 0.02))],
    ],
    // The hand lies still for a second, then she goes to meet it, the way the game's rats do; the shot ends as she steps into it.
    each: (f, t) => {
      if (t > 3.7 && f.hub.offer.active && f.who('Hazel').goal === 'film') f.tell('Hazel', 'hand', meetHand);
    },
  },
  treat: {
    before(f) {
      cast(f, 'Hazel', 'Slate');
      f.seat('Slate', -2.6, 0.05, 1.4, on('sniff', { power: 0.4 }));
      f.seat('Hazel', -2.47, 0.06, 1.4, on('sniff', { power: 0.6 }));
      lean(f, true);
      f.g.player.select(f.who('Hazel').id);
      f.g.player.setTool('treat');
      f.run(1);
      // (Shown to her, not to a place: the hand turns the gap between thumb and forefinger to her face, and so to the camera.)
      f.tap(f.back('Hazel'));
      f.run(2.6);
    },
    // Nobody pushes it at her: she comes for it.
    cues: [[0.4, f => f.tell('Hazel', 'hand', meetHand)]],
  },
  stroke: {
    before(f) {
      cast(f, 'Hazel', 'Domino', 'Slate');
      f.seat('Slate', -2.6, 0.0, 1.4, on('rest'));
      f.seat('Domino', -2.53, 0.27, 1.2, on('groomFace', { power: 0.7 }));
      f.seat('Hazel', -2.4, 0.04, 1.2, on('rest', { power: 0.4 }));
      lean(f, true);
      f.pointer('move', f.back('Hazel'));
      f.pointer('down', f.back('Hazel'));
      f.run(2.6);
    },
  },
  scoop: {
    before(f) {
      SHOTS.stroke!.before!(f);
      f.pointer('up', f.back('Hazel'));
      f.run(0.6);
      f.press(/^Pick up Hazel/);
    },
    // (She sits in the hand, which is on its way out.)
    ready: f => f.who('Hazel').zone === 'hand' && f.who('Hazel').act.t > 0.1,
    wait: 4,
  },
  shoulder: {
    before(f) {
      SHOTS.scoop!.before!(f);
      f.run(5);
      f.press('Step back');
      f.run(2);
      f.press(/sit on your shoulder/);
      f.run(3);
    },
    ready: f => f.who('Hazel').zone === 'shoulder',
    wait: 4,
  },
  // ─── one morning
  pups: {
    before(f) {
      f.empty();
      f.add({ ...FAMILY[0]!, trust: 0.95 });
      const mother = f.who('Hazel').rat,
        coats = [COAT.agouti, COAT.blackHooded, COAT.fawnHooded, COAT.agouti, COAT.blueBerkshire, COAT.blackHooded],
        at: [number, number, number][] = [
          [-2.372, -0.055, -1.6],
          [-2.365, -0.018, -1.45],
          [-2.372, 0.018, -1.7],
          [-2.362, 0.052, -1.9],
          [-2.318, -0.035, -1.3],
          [-2.315, 0.03, -2],
        ];
      f.run(0.2);
      ['Pip', 'Fern', 'Moss', 'Wren', 'Bean', 'Oat'].forEach((name, i) => {
        const r = f.add({ name, days: 14, coat: coats[i]!, sex: i % 2 ? 'm' : 'f', trust: 0.7, at: [-2.35, 0] });
        r.motherId = mother.id;
        r.source = 'bred';
      });
      f.run(0.2);
      f.seat('Hazel', -2.445, 0, Math.PI, on('nurse', { power: 0.3 }));
      ['Pip', 'Fern', 'Moss', 'Wren', 'Bean', 'Oat'].forEach((name, i) =>
        f.seat(name, ...at[i]!, on(i > 3 ? 'sleepPile' : 'huddle', { power: 0.6, partner: mother.id })),
      );
      f.run(3);
    },
    // One of them has something to say now and then (as in src/mind/family.ts).
    cues: (
      [
        [1.3, 'Fern'],
        [3.1, 'Oat'],
        [4.6, 'Wren'],
      ] as const
    ).map(([t, name]) => [t, f => f.hub.sound('chirp', f.who(name).body.pos, 0.25, 1.6)]),
  },
  trick: {
    before(f) {
      cast(f, 'Domino');
      f.seat('Domino', -0.81, -0.45, -1.1, on('sniff', { power: 0.6 }), { zone: 'bed' });
      f.g.player.enter('sit');
      f.run(3);
      f.taught('Domino', 'spin');
      f.g.player.select(f.who('Domino').id);
      f.g.player.setTool('clicker');
      f.run(2);
      f.letGo('Domino');
      f.run(0.05);
    },
    cues: [
      [0.3, f => f.g.player.cue('spin')],
      [2.1176, f => f.g.player.click()],
    ],
  },
  maze: {
    before(f) {
      cast(f, 'Slate');
      maze(f, 5);
      f.run(0.3);
      const start = [MAZE_X0 + 0.5 * MAZE.cell, MAZE_Z0 + 0.5 * MAZE.cell] as const,
        goal = new Vector3(MAZE_X0 + (MAZE.n - 0.5) * MAZE.cell, MAZE.y, MAZE_Z0 + (MAZE.n - 0.5) * MAZE.cell);
      f.seat('Slate', ...start, 1, on('sniff'), { zone: 'maze' });
      f.run(0.5);
      f.tell('Slate', 'film', function* (a): Script {
        yield* a.go(goal, { gait: 'trot' });
        a.set('sniff', { power: 0.8 });
        yield () => false;
      });
      f.run(4);
    },
  },
  // ─── night
  telly: {
    before(f) {
      cast(f, 'Hazel', 'Biscuit');
      f.seat('Hazel', -0.55, -0.35, 0.05, [['groomFace', 3.4, { power: 0.6 }], ...on('sniff', { power: 0.4, look: new Vector3(-0.35, 1.15, 1.5) })], {
        zone: 'bed',
      });
      f.seat('Biscuit', -0.4, -0.38, -0.2, on('rest', { power: 0.2, look: new Vector3(-0.35, 1.15, 1.5) }), { zone: 'bed' });
      f.run(1);
    },
  },
  heap: {
    before(f) {
      cast(f);
      const c = [-2.4, -0.06] as const,
        with_ = { power: 0.1, side: 1, partner: f.who('Hazel').id };
      f.seat('Hazel', c[0], c[1], 0.4, on('sleepPile', with_));
      f.seat('Domino', c[0] + 0.085, c[1] + 0.02, 3.5, on('sleepPile', with_));
      f.seat('Biscuit', c[0], c[1] + 0.095, 1.7, on('sleepPile', with_));
      f.seat('Slate', c[0] - 0.09, c[1] + 0.03, -0.4, on('sleepPile', with_));
      f.run(6);
    },
  },
  night: { before: f => SHOTS.heap!.before!(f) },
  title: { before: f => SHOTS.heap!.before!(f) },
};
