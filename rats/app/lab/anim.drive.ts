/** Stands in for the mind: moves a body the way each behaviour is meant to be driven, so the animator can be judged and tested alone. */
import * as THREE from 'three';
import rigText from '../public/assets/rat/rig.json?raw';
import type { BehaviourId, Morph, Rat, RatRuntime, RatView } from '../src/core/types';
import { ridge } from '../src/rig/ridge';

export const ADULT: Morph = {
  scale: 1,
  head: 1,
  ears: 1,
  legs: 1,
  tail: 1,
  pup: 0,
  fat: 0,
  belly: 0,
  fur: 1,
  pink: 0,
  grey: 0,
  eyesOpen: 1,
  coordination: 1,
  energy: 1,
  stage: 'adult',
};
export const STAGES: Record<string, Morph> = {
  adult: ADULT,
  senior: { ...ADULT, scale: 1.08, fat: -0.4, grey: 1, coordination: 0.62, energy: 0.5, stage: 'senior' },
  newborn: {
    ...ADULT,
    scale: 0.27,
    head: 1.46,
    ears: 0.3,
    legs: 0.62,
    tail: 0.42,
    pup: 1,
    fur: 0,
    pink: 1,
    eyesOpen: 0,
    coordination: 0.05,
    energy: 0.15,
    stage: 'pup',
  },
  pup: {
    ...ADULT,
    scale: 0.44,
    head: 1.38,
    ears: 0.55,
    legs: 0.7,
    tail: 0.6,
    pup: 0.95,
    fur: 0.35,
    pink: 0.2,
    eyesOpen: 0,
    coordination: 0.22,
    energy: 0.3,
    stage: 'pup',
  },
  weanling: { ...ADULT, scale: 0.6, head: 1.2, ears: 0.92, legs: 0.86, tail: 0.85, pup: 0.45, coordination: 0.85, stage: 'juvenile' },
};

export function runtime(morph: Morph = ADULT, dumbo = false): RatRuntime {
  const p = () => new THREE.Vector3(),
    up = () => new THREE.Vector3(0, 1, 0),
    z = () => new THREE.Vector3(0, 0, 1);
  return {
    rat: { id: 'lab', coat: { dumbo } } as unknown as Rat,
    morph,
    body: {
      pos: p(),
      prevPos: p(),
      up: up(),
      prevUp: up(),
      fwd: z(),
      prevFwd: z(),
      speed: 0,
      turn: 0,
      mode: 'ground',
      surface: 'floor',
      vy: 0,
    },
    act: { id: 'idle', t: 0, dur: Infinity, power: 0.6, look: null, partner: null, holding: null, side: 0 },
    mood: { fear: 0, joy: 0.2, arousal: 0.4, sleepiness: 0 },
    gaze: null,
  };
}
export function setAct(rt: RatRuntime, id: BehaviourId, o: Partial<RatRuntime['act']> = {}): void {
  rt.act = { id, t: 0, dur: Infinity, power: 0.6, look: null, partner: null, holding: null, side: 0, ...o };
}

export const STEP = 1 / 60;
/** One fixed step of plain motion: forward speed and turn rate on the plane it stands on. */
export function step(rt: RatRuntime, speed: number, turn: number): void {
  const b = rt.body;
  b.prevPos.copy(b.pos);
  b.prevFwd.copy(b.fwd);
  b.prevUp.copy(b.up);
  b.speed = speed;
  b.turn = turn;
  b.fwd.applyAxisAngle(b.up, turn * STEP).normalize();
  b.pos.addScaledVector(b.fwd, speed * STEP);
  rt.act.t += STEP;
}

const rig = JSON.parse(rigText) as { joints: { name: string; at: number[] }[] };
/** The little of a RatView the animator looks at (points as in src/rig/view.ts). */
export function view(root: THREE.Object3D, bones: Record<string, THREE.Bone>): RatView {
  // Offsets from the joints of rig.json: middle of the skull, incisors, skin of the back.
  const at = (b: string, x: number, y: number, z: number) => (o: THREE.Vector3) => {
    bones[b]!.updateWorldMatrix(true, false);
    return bones[b]!.localToWorld(o.set(x, y, z));
  };
  const rest = (b: string, x: number, y: number, z: number, o: THREE.Vector3) => {
    const j = rig.joints.find(k => k.name === b)!.at;
    return at(b, x - j[0]!, y - j[1]!, z - j[2]!)(o);
  };
  return {
    id: 'lab',
    root,
    update() {},
    headPos: at('head', 0, -0.0055, 0.0215),
    mouthPos: at('head', 0, -0.0262, 0.0501),
    backPos: at('spine2', 0, 0.0197, 0.0055),
    ridge: (along: number, o: THREE.Vector3) => ridge(along, rest, o),
    paws: [true, true, true, true] as const,
    raycast: () => null,
    touch() {},
    given() {},
    dispose() {},
  };
}

const W = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
export interface Scene2 {
  a: RatRuntime;
  b: RatRuntime | null;
}
export interface Scenario {
  /** Set up at the start of the act (after a second of standing). */
  start(s: Scene2): void;
  /** Each fixed step; t = seconds since start. */
  run?(s: Scene2, t: number): void;
  partner?: boolean;
  prop?: 'spout' | 'lever' | 'wall' | 'wire' | 'food' | 'bowl' | 'wheel' | 'gap';
  dur: number;
}
const still = (id: BehaviourId, dur: number, o: Partial<RatRuntime['act']> = {}, prop?: Scenario['prop']): Scenario => ({
  dur,
  prop,
  start: s => setAct(s.a, id, { ...o, look: o.look?.clone() ?? null }),
});
const go = (id: BehaviourId, speed: number, turn: number, dur: number, o: Partial<RatRuntime['act']> = {}): Scenario => ({
  dur,
  start: s => setAct(s.a, id, { ...o }),
  run: s => step(s.a, speed, turn),
});
const wall = (s: Scene2) => {
  const b = s.a.body;
  b.up.set(0, 0, -1);
  b.prevUp.copy(b.up);
  b.fwd.set(0, 1, 0);
  b.prevFwd.copy(b.fwd);
  b.pos.set(0, 0.1, 0.2);
  b.prevPos.copy(b.pos);
  b.mode = 'climb';
  b.surface = 'wire';
};
const arc = (s: Scene2, t: number, t0: number, T: number, dist: number, rise: number): void => {
  const b = s.a.body,
    x = (t - t0) / T;
  b.prevPos.copy(b.pos);
  b.prevFwd.copy(b.fwd);
  b.prevUp.copy(b.up);
  s.a.act.t += STEP;
  if (x >= 0 && x <= 1) {
    b.mode = 'air';
    const g = 9.8,
      vy = (rise + 0.5 * g * T * T) / T;
    b.vy = vy - g * (t - t0);
    b.pos.z += (dist / T) * STEP;
    b.pos.y = vy * (t - t0) - 0.5 * g * (t - t0) ** 2;
    b.speed = dist / T;
  } else {
    b.mode = 'ground';
    b.vy = 0;
    b.speed = 0;
    if (x > 1) b.pos.y = rise;
  }
};
const pair = (a: BehaviourId, b: BehaviourId, place: (b: RatRuntime['body']) => void, dur: number, sides: [number, number] = [0, 0]): Scenario => ({
  dur,
  partner: true,
  start: s => {
    place(s.b!.body);
    s.b!.body.prevPos.copy(s.b!.body.pos);
    s.b!.body.prevFwd.copy(s.b!.body.fwd);
    setAct(s.a, a, { partner: 'b', side: sides[0] });
    setAct(s.b!, b, { partner: 'a', side: sides[1] });
  },
});

export const SCENARIOS: Record<string, Scenario> = {
  idle: still('idle', 6),
  sniff: still('sniff', 4),
  walk: go('walk', 0.14, 0, 1.4),
  walkSlow: go('walk', 0.07, 0, 2.4),
  walkFast: go('walk', 0.3, 0, 0.8),
  trot: go('walk', 0.5, 0, 0.6),
  bound: go('chase', 0.95, 0, 0.7),
  walkTurn: go('walk', 0.12, 1.2, 6),
  turn: go('idle', 0, 1.6, 2),
  back: go('walk', -0.07, 0, 2),
  rearUp: still('rearUp', 4),
  rearWall: still('rearUp', 4, { look: W(0, 0.17, 0.092) }, 'wall'),
  groomFace: still('groomFace', 9),
  groomFlank: still('groomFlank', 5, { side: 1 }),
  scratch: still('scratch', 3, { side: 1 }),
  eat: still('eat', 6, { holding: 'pellet' }),
  eatTreat: still('eat', 5, { holding: 'treat' }),
  eatBowl: still('eat', 5, { look: W(0, 0.022, 0.125) }, 'bowl'),
  drink: still('drink', 4, { look: W(0, 0.085, 0.125) }, 'spout'),
  climb: {
    dur: 2.4,
    prop: 'wire',
    start: s => {
      wall(s);
      setAct(s.a, 'climb');
    },
    run: s => step(s.a, 0.08, 0),
  },
  squeeze: go('squeeze', 0.08, 0, 2),
  dig: still('dig', 4),
  carry: go('carry', 0.16, 0, 1.6, { holding: 'paper' }),
  nest: still('nest', 5, { holding: 'paper' }),
  stretch: still('stretch', 4, { dur: 3.6 }),
  yawn: still('yawn', 2.4, { dur: 2.2 }),
  sleepCurl: still('sleepCurl', 8, { side: 1 }),
  sleepPile: still('sleepPile', 6, { side: -1 }),
  sleepFlat: still('sleepFlat', 6),
  rest: still('rest', 5),
  huddle: still('huddle', 5),
  flop: still('flop', 4, { side: 1 }),
  startle: still('startle', 1.6, { power: 1 }),
  freeze: still('freeze', 3),
  popcorn: still('popcorn', 1.4, { power: 0.9 }),
  brux: still('brux', 3),
  chew: still('chew', 3, { look: W(0, 0.03, 0.12) }),
  beg: still('beg', 4, { look: W(0, 0.24, 0.12) }),
  stand: still('stand', 4, { look: W(0, 0.26, 0.05) }),
  spin: { dur: 1.6, start: s => setAct(s.a, 'spin', { side: 1 }), run: (s, t) => step(s.a, t < 1.25 ? 0.05 : 0, t < 1.25 ? 5.03 : 0) },
  jump: { dur: 1.3, prop: 'gap', start: s => setAct(s.a, 'jump'), run: (s, t) => arc(s, t, 0.4, 0.26, 0.3, 0.0) },
  pressLever: still('pressLever', 2.6, { look: W(0, 0.055, 0.125) }, 'lever'),
  fetch: go('fetch', 0.2, 0, 1.4, { holding: 'ball' }),
  peek: still('peek', 4),
  nurse: still('nurse', 5),
  wheel: {
    dur: 1,
    prop: 'wheel',
    start: s => {
      setAct(s.a, 'wheel');
      s.a.body.mode = 'wheel';
    },
    run: s => {
      step(s.a, 0, 0);
      s.a.body.speed = 0.7;
    },
  },
  ride: {
    dur: 4,
    start: s => {
      setAct(s.a, 'ride');
      s.a.body.mode = 'ride';
    },
    run: (s, t) => {
      const b = s.a.body;
      b.prevPos.copy(b.pos);
      b.prevUp.copy(b.up);
      s.a.act.t += STEP;
      b.pos.set(Math.sin(t * 6) * 0.012, 0.02 * Math.abs(Math.sin(t * 6)), t * 0.35);
      b.up.set(Math.sin(t * 6) * 0.12, 1, 0).normalize();
    },
  },
  held: {
    dur: 4,
    start: s => {
      setAct(s.a, 'held', { power: 0.3 });
      s.a.body.mode = 'held';
    },
    run: (s, t) => {
      const b = s.a.body;
      b.prevPos.copy(b.pos);
      s.a.act.t += STEP;
      b.pos.set(0, 0.1 + 0.01 * Math.sin(t * 2), 0.02 * Math.sin(t * 1.3));
    },
  },
  heldTense: {
    dur: 4,
    start: s => {
      setAct(s.a, 'held', { power: 0.9 });
      s.a.mood.fear = 0.9;
      s.a.body.mode = 'held';
    },
    run: s => {
      const b = s.a.body;
      b.prevPos.copy(b.pos);
      s.a.act.t += STEP;
      b.pos.y = 0.1;
    },
  },
  /** A minute of an evening cut short: how one thing runs into the next. */
  evening: {
    dur: 14,
    start: s => setAct(s.a, 'sleepCurl', { side: 1 }),
    run: (s, t) => {
      const next: [number, BehaviourId, number][] = [
        [3, 'stretch', 0],
        [6, 'walk', 0.12],
        [7.2, 'rearUp', 0],
        [8.8, 'eat', 0],
        [10.6, 'startle', 0],
        [11.2, 'walk', 0.8],
        [11.8, 'groomFace', 0],
      ];
      let v = 0,
        now: BehaviourId = 'sleepCurl';
      for (const [at, id, speed] of next)
        if (t >= at - 1e-6) {
          v = speed;
          now = id;
        }
      if (s.a.act.id !== now)
        setAct(s.a, now, now === 'stretch' ? { dur: 2.8 } : now === 'eat' ? { holding: 'pellet' } : now === 'startle' ? { power: 1 } : {});
      step(s.a, v, 0);
    },
  },
  hop: { dur: 1.2, start: s => setAct(s.a, 'popcorn', { power: 0.9, side: 1, dur: 0.4 }), run: (s, t) => arc(s, t, 0, 0.202, 0.02, 0) },
  pinFace: pair(
    'pin',
    'pinned',
    b => {
      b.pos.set(0, 0, 0.062);
      b.fwd.set(0, 0, -1);
    },
    4,
  ),
  pin: pair(
    'pin',
    'pinned',
    b => {
      b.pos.set(0, 0, 0.055);
      b.fwd.set(1, 0, 0);
    },
    5,
  ),
  wrestle: pair(
    'wrestle',
    'wrestle',
    b => {
      b.pos.set(0, 0, 0.136);
      b.fwd.set(0, 0, -1);
    },
    6,
    [1, -1],
  ),
  allogroom: pair(
    'allogroom',
    'groomed',
    b => {
      b.pos.set(0.075, 0, 0.075);
      b.fwd.set(-0.55, 0, 0.83).normalize();
    },
    5,
  ),
};
