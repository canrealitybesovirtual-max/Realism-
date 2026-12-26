// Reads a record of single steps (tools/frames/record.ts) and says what cannot be so. Metres, seconds, degrees; a step is 1/60 s.
/** What a living hand, a rat, an eye and a thing can do. Each limit with a word on why it lies there. */
export const LIMITS = {
  hand: {
    speed: 3, //      m/s; an unhurried reach peaks at 1 to 2, the quickest gesture here (the clicker) is allowed 3
    kick: 0.9, //     m/s more or less from one step to the next, that is 54 m/s2: people reach with 10 to 30
    turn: 15, //      degrees a step (900 a second); a wrist flicks with about 1000 at the very most
    turnKick: 7, //   change of that from one step to the next
    finger: 0.02, //  a fingertip against the wrist: 1.2 m/s, a quick snap of the fingers
    fingerKick: 0.012,
  },
  rat: {
    speed: 4, //      m/s; a bolting rat runs 3 to 3.5
    kick: 1.8, //     m/s in one step: a landing from half a metre brakes the trunk by that
    turn: 24, //      degrees a step; a startled rat turns round in 0.15 s
    joint: 0.028, //  a joint against the body in one step: 1.7 m/s, a hind foot kicking off
    jointKick: 0.022,
    tail: 0.05, // (the tip of the tail whips)
    apart: 0.05, //   between where its mind has it and where it is drawn (the trunk leans that far over its paws)
    air: 0.007, //    under a paw that is said to stand: more than the fur between the toes
    sunk: 0.012, //   a sole in loose bedding or a blanket
    float: 0.012, //  under the lowest point of the whole rat
  },
  eye: {
    speed: 2.6, //    m/s; standing up from a crouch, or the lean toward the cage
    kick: 0.55, //    m/s in one step: more is seen as a jolt
    turn: 5, //       degrees a step while nobody drags the view
    turnKick: 1.6,
    lens: 1.3, //     degrees of the angle of view in one step
    lensKick: 0.5,
  },
  thing: {
    speed: 2, //      m/s; a pushed ball rolls with 0.4
    amount: 6, //     g or ml in one step; food falls at some 50 g a second
    door: 0.11, //    radians a step, 6.6 a second: a leaf that is pushed swings with 3
    lid: 0.07, //     share of the way in one step
    hop: 0.025, //    a treat changing hands: more than its own length
  },
  /** How deep a hand may go into what: things that give way, and boxes that are only roughly what they stand for. */
  into: {
    wire: 0.004,
    'wire roof': 0.004,
    'door leaf': 0.006, //   a bar pressed into the skin; hooked fingers curl round the leaf's edge wire
    bedding: 0.015,
    'nest floor': 0.004,
    'nest wall': 0.004,
    'nest roof': 0.004,
    'dig wall': 0.004, // paper gives way, wood does not
    hammock: 0.02,
    'hammock under': 0.02,
    bed: 0.025,
    cloth: 0.025, // cloth sags under a hand
    table: 0.003,
    floor: 0.003,
    tunnel: 0.004,
    'wheel rim': 0.004,
    'wheel back': 0.004,
    shelf: 0.003,
    deck: 0.003,
    divider: 0.003,
    foodBowl: 0.004,
    chewBlock: 0.004,
    'perch or cup': 0.004,
    ball: 0.004,
    other: 0.03, // furniture is known by the box round it only
    rat: 0.01, //    fur and the soft skin under it
  },
  /** The same for a rat's own body: what tests/contact.test.ts calls deep. Up to there it happens now and then, and is counted there. */
  ratInto: { ground: 0.01, wire: 0.01, 'door leaf': 0.01, other: 0.02 },
  hold: {
    fur: 0.008, //   skin to skin with fur between: touching
    both: 0.02, //   the second of two hands that carry
    pinch: 0.003, // from finger to what it pinches
    settle: 0.5, //  s that hands have to close after the holding began
  },
  busy: 12, //       s; no hand work lasts longer
  up: 2.5, //        s a hand may stay in the picture with nothing to do
  answer: 1.5, //    s in which something has to follow a button
  heard: { hand: 0.12, rat: 0.09, wheel: 0.22 }, // m from a sound to what makes it
  bite: 2.5, //      s; nobody eats up a treat in less
};
/** Left out of the findings, and why. They are counted in the report. */
const HARMLESS = {
  veil: 'behind the closed veil (black picture): rats are carried home, the view may change at once',
  drag: 'the view turns because the player drags it',
  unseen: 'out of the picture',
  modal: 'the laptop fills the picture',
};

const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  len = a => Math.hypot(...a),
  far = (a, b) => len(sub(a, b)),
  DEG = 180 / Math.PI,
  angle = (p, q) => 2 * Math.acos(Math.min(1, Math.abs(p[0] * q[0] + p[1] * q[1] + p[2] * q[2] + p[3] * q[3]))) * DEG;
/** Turns v back by the quaternion q. */
function back(q, v) {
  const [x, y, z, w] = [-q[0], -q[1], -q[2], q[3]],
    a = 2 * (y * v[2] - z * v[1]),
    b = 2 * (z * v[0] - x * v[2]),
    c = 2 * (x * v[1] - y * v[0]);
  return [v[0] + w * a + y * c - z * b, v[1] + w * b + z * a - x * c, v[2] + w * c + x * b - y * a];
}
const cm = x => `${(x * 100).toFixed(1)} cm`,
  mm = x => `${(x * 1000).toFixed(0)} mm`,
  at3 = (l, i) => [l[i * 3], l[i * 3 + 1], l[i * 3 + 2]],
  SIDE = ['right hand', 'left hand'];

/** Joints of a rat as its own body has them. */
const owned = new WeakMap();
function own(r) {
  let l = owned.get(r);
  if (!l) owned.set(r, (l = Array.from({ length: r.j.length / 3 }, (_, k) => back(r.q, sub(at3(r.j, k), r.p)))));
  return l;
}

/** Findings of one kind about one thing that lie close together are one finding. */
class Book {
  constructor(frames) {
    this.frames = frames;
    this.open = new Map();
    this.all = [];
    this.left = new Map();
  }
  /** `bad`: how many times the limit. `text` belongs to the worst step. */
  add(n, kind, who, bad, text) {
    const key = kind + who,
      f = this.open.get(key);
    if (f && n - f.to <= 12) {
      f.to = n;
      f.steps++;
      if (bad > f.bad) Object.assign(f, { bad, worst: n, text });
    } else {
      const g = { from: n, to: n, worst: n, steps: 1, kind, who, bad, text };
      this.open.set(key, g);
      this.all.push(g);
    }
  }
  skip(why) {
    this.left.set(why, (this.left.get(why) ?? 0) + 1);
  }
}

/** Speed, turn, and how suddenly both change, of something with a place (and a frame). */
function path(book, n, kind, who, [a, b, c], [p, q, r], L, skip) {
  // a b c: places two steps ago, one ago, now (or null); p q r: turns
  if (!b || !c) return;
  const d = far(b, c);
  const say = (k, bad, text) => (skip ? book.skip(skip) : book.add(n, k, who, bad, text));
  if (d > L.speed / 60) say('jump', (d * 60) / L.speed, `${who} jumps ${cm(d)} in one step (${(d * 60).toFixed(1)} m/s)`);
  else if (a) {
    const e = len(sub(sub(c, b), sub(b, a))) * 60;
    if (e > L.kick) say('jolt', e / L.kick, `${who} changes its speed by ${e.toFixed(2)} m/s from one step to the next`);
  }
  if (!q || !r) return;
  const t = angle(q, r);
  if (t > L.turn) say('snap', t / L.turn, `${who} turns ${t.toFixed(0)} degrees in one step`);
  else if (p && L.turnKick) {
    const u = Math.abs(t - angle(p, q));
    if (u > L.turnKick) say('snap', u / L.turnKick, `${who} begins or stops turning by ${(u * 60).toFixed(0)} degrees a second within one step`);
  }
}

export function judge(frames) {
  const L = LIMITS,
    book = new Book(frames),
    items = [],
    prompts = [];
  // What is only written down when it changes is filled in again.
  frames.forEach((f, i) => {
    items.push(f.items ?? items[i - 1] ?? []);
    prompts.push(f.prompts ?? prompts[i - 1] ?? []);
  });
  const names = new Map(items.flat().map(i => [i[0], i[1]]));
  const poses = new Map();
  let busy = 0,
    idle = [0, 0],
    held = 0;
  frames.forEach((f, n) => {
    const b = frames[n - 1],
      a = frames[n - 2],
      E = f.ev ?? [];
    if (!b) return;

    // ── eyes
    const drag = [f, b, a].some(x => x?.ev?.some(e => (e[0] === 'pointer' && e[1] === 'move') || e[0] === 'wheel')),
      veil = f.dark || b.dark ? HARMLESS.veil : f.modal ? HARMLESS.modal : null,
      eye = x => x && [x.cam.slice(0, 3), x.cam.slice(3, 7)];
    {
      const [A, B, C] = [a, b, f].map(eye);
      path(book, n, 'eye', 'the view', [A?.[0], B[0], C[0]], [null, null, null], L.eye, veil);
      path(book, n, 'eye', 'the view ', [B[0], B[0], B[0]], [A?.[1], B[1], C[1]], L.eye, veil ?? (drag ? HARMLESS.drag : null));
      const z = f.cam[7] - b.cam[7],
        y = a ? b.cam[7] - a.cam[7] : z;
      if (Math.abs(z) > L.eye.lens && !veil)
        book.add(n, 'zoom', 'lens', Math.abs(z) / L.eye.lens, `the angle of view jumps by ${z.toFixed(1)} degrees`);
      else if (Math.abs(z - y) > L.eye.lensKick && !veil)
        book.add(n, 'zoom', 'lens', Math.abs(z - y) / L.eye.lensKick, `the zoom begins or stops with a jolt (${(z - y).toFixed(2)} degrees a step)`);
    }

    // ── hands
    for (const i of [0, 1]) {
      const [A, B, C] = [a?.hands[i], b.hands[i], f.hands[i]],
        who = `the ${SIDE[i]}`;
      if (!B !== !C) {
        const h = B ?? C;
        if (h.seen > 0 && !veil)
          book.add(
            n,
            'appear',
            who,
            1 + h.seen,
            `${who} ${C ? 'appears' : 'vanishes'} within the picture (${(h.seen * 100).toFixed(0)} % of it is seen)`,
          );
        else book.skip(HARMLESS.unseen);
      }
      if (C) {
        const skip = veil ?? (!C.seen && !B?.seen ? HARMLESS.unseen : null);
        path(book, n, 'hand', who, [A?.w, B?.w, C.w], [A?.q, B?.q, C.q], L.hand, skip);
        if (B)
          for (let k = 0; k < 5; k++) {
            const [r, s, t] = [A, B, C].map(h => h && back(h.q, sub(at3(h.tips, k), h.w))),
              d = far(s, t),
              e = r ? len(sub(sub(t, s), sub(s, r))) : 0,
              tip = `a fingertip (${['index', 'middle', 'ring', 'little finger', 'thumb'][k]}) of ${who}`;
            if (skip) continue;
            if (d > L.hand.finger) book.add(n, 'finger', who, d / L.hand.finger, `${tip} snaps ${cm(d)} in one step`);
            else if (e > L.hand.fingerKick) book.add(n, 'finger', who, e / L.hand.fingerKick, `${tip} starts or stops with a jolt (${cm(e)})`);
          }
        for (const h of C.hits) {
          const most = L.into[h.what] ?? L.into.other;
          if (h.deep > most && !h.seen) book.skip(HARMLESS.unseen);
          else if (h.deep > most)
            book.add(
              n,
              'through',
              who + h.what,
              h.deep / most,
              `${who} (${h.part}) goes ${mm(h.deep)} into ${/^(wire|bedding)/.test(h.what) ? 'the ' : ''}${h.what} at ${h.at.map(x => x.toFixed(3))}`,
            );
        }
        for (const [id, t] of Object.entries(C.on)) {
          if (t.deep > L.into.rat)
            book.add(
              n,
              'through',
              who + id,
              t.deep / L.into.rat,
              `${who} (${t.part}) goes ${mm(t.deep)}${t.deep > 0.021 ? ' or more' : ''} into the ${t.on} of ${id}`,
            );
        }
        if (C.pinch && C.seen > 0) {
          const [t, g] = C.pinch;
          if (Math.max(t, g) > L.hold.pinch && C.pose === 'pinch' && C.prop)
            book.add(
              n,
              'hold',
              `${who} treat`,
              Math.max(t, g) / L.hold.pinch,
              `the treat is not between the fingertips of ${who}: ${mm(t)} from the thumb, ${mm(g)} from the finger`,
            );
        }
        // A hand that cannot make up its mind.
        const turns = [];
        for (let k = Math.max(1, n - 15); k <= n; k++)
          if (frames[k].hands[i] && frames[k - 1].hands[i] && frames[k].hands[i].pose !== frames[k - 1].hands[i].pose) turns.push(k);
        if (turns.length >= 4 && turns.at(-1) === n && !skip)
          book.add(
            n,
            'flicker',
            who,
            turns.length / 3,
            `${who} goes to and fro between "${B?.pose}" and "${C.pose}", ${turns.length} times in a quarter of a second`,
          );
        const rests = !f.busy && !f.bound && !f.signs && !f.offUp && f.tool === 'hand' && !f.laid && !f.petting && !f.holding;
        idle[i] = rests && C.seen > 0 ? idle[i] + 1 : 0;
        if (idle[i] > L.up * 60) book.add(n, 'up', who, 1, `${who} has stayed in the picture for ${(idle[i] / 60).toFixed(1)} s with nothing to do`);
      } else idle[i] = 0;
    }

    // ── what is held
    busy = f.busy ? busy + 1 : 0;
    if (busy > L.busy * 60) book.add(n, 'busy', 'hands', busy / 60 / L.busy, `the hands have been busy for ${(busy / 60).toFixed(1)} s`);
    for (const [id, r] of Object.entries(f.rats)) {
      const w = r.where;
      if ((w === 'hand') !== (f.holding === id) && !f.busy)
        book.add(n, 'place', id, 2, `${id} is in "${w}" while the hands hold ${f.holding ?? 'nobody'}`);
      if ((w === 'shoulder') !== (f.shoulder === id) && !f.busy)
        book.add(n, 'place', `${id} shoulder`, 2, `${id} is in "${w}" while on the shoulder sits ${f.shoulder ?? 'nobody'}`);
    }
    held = f.holding ? held + 1 : 0;
    if (f.holding && f.rats[f.holding]) {
      const id = f.holding,
        near = f.hands.map(h => h?.on[id]),
        least = Math.min(...near.map(t => t?.gap ?? 9));
      if (least > L.hold.fur)
        book.add(
          n,
          'hold',
          id,
          least / L.hold.fur,
          `${id} is carried by nothing: the nearest hand is ${least > 8 ? 'nowhere near' : `${cm(least)} off its skin`}`,
        );
      else if (f.hold !== 'over' && held > L.hold.settle * 60 && !near.some(t => t && t.under > 0 && t.gap < L.hold.fur))
        book.add(n, 'hold', `${id} under`, 1.5, `${id} is carried without a hand under it`);
      if (f.hold === 'both') {
        const since = n - frames.slice(0, n).findLastIndex(x => x.hold !== 'both');
        if (since > L.hold.settle * 60)
          f.hands.forEach((h, i) => {
            const g = h?.on[id]?.gap ?? 9;
            if (g > L.hold.both)
              book.add(
                n,
                'hold',
                `${id}${i}`,
                Math.min(9, g / L.hold.both),
                `the ${SIDE[i]}, one of the two that carry ${id}, is ${g > 8 ? 'not there' : `${cm(g)} off it`}`,
              );
          });
      }
    }

    // ── rats
    for (const [id, now] of Object.entries(f.rats)) {
      if (!b.rats[id]) {
        if (now.seen && !veil) book.add(n, 'appear', id, 2, `${id} appears within the picture`);
        poses.delete(id);
        continue;
      }
      const C = now,
        P = poses.get(id) ?? [];
      // Far off, asleep and out of sight they are posed every second to sixth step only: what lies between counts as one even movement.
      if (P[0] && String(P[0].r.j) === String(C.j) && String(P[0].r.p) === String(C.p)) continue;
      const [o, w] = P,
        gap = o ? n - o.n : 1,
        was = o && w ? o.n - w.n : 1,
        // One step back at the pace of now, and one more at the pace of before.
        even = (c, y, z) => {
          const B = c.map((v, i) => v + (y[i] - v) / gap);
          return [z && B.map((v, i) => v - (y[i] - z[i]) / was), B, c];
        };
      const B = o?.r ?? b.rats[id];
      poses.set(id, [{ n, r: C, own: own(C) }, o]);
      const skip = veil ?? (!C.seen && !B.seen ? HARMLESS.unseen : null);
      path(book, n, 'rat', id, even(C.p, B.p, w?.r.p), [null, null, null], L.rat, skip);
      const turned = angle(B.q, C.q) / gap;
      if (turned > L.rat.turn && !skip)
        book.add(n, 'snap', id, turned / L.rat.turn, `${id} (${C.act}) turns ${turned.toFixed(0)} degrees in one step`);
      const J = f.joints ?? [];
      if (!skip && o)
        for (let k = 0; k < J.length; k++) {
          const name = J[k];
          if (/^(ear|whisk|eye|jaw|nose)/.test(name)) continue; // these flick
          const [r, s, t] = even(own(C)[k], o.own[k], w?.own[k]),
            d = far(s, t),
            e = r ? len(sub(sub(t, s), sub(s, r))) : 0,
            tail = /^tail/.test(name),
            most = tail ? L.rat.tail : L.rat.joint,
            kick = tail ? L.rat.tail : L.rat.jointKick;
          if (d > most)
            book.add(n, 'limb', id + (tail ? 'tail' : 'limb'), d / most, `${name} of ${id} (${C.act}) jumps ${cm(d)} against its body in one step`);
          else if (e > kick)
            book.add(n, 'limb', id + (tail ? 'tail' : 'limb'), e / kick, `${name} of ${id} (${C.act}) starts or stops with a jolt (${cm(e)})`);
        }
      if (C.off > L.rat.apart && !veil)
        book.add(n, 'place', `${id} apart`, C.off / L.rat.apart, `${id} is drawn ${cm(C.off)} from where its mind has it`);
      if (C.low !== null) {
        if (C.low > L.rat.float)
          book.add(n, 'float', id, C.low / L.rat.float, `${id} (${C.act}, ${C.where}) floats ${cm(C.low)} over what is under it`);
        else
          C.soles.forEach((s, k) => {
            const paw = `the ${['left fore', 'right fore', 'left hind', 'right hind'][k]} paw of ${id} (${C.act})`;
            if (C.paws[k] && B.paws[k] && s > L.rat.air) book.add(n, 'paw', id + k, s / L.rat.air, `${paw} stands ${mm(s)} over the ground`);
            else if (s < -L.rat.sunk) book.add(n, 'paw', `${id + k}u`, -s / L.rat.sunk, `${paw} is ${mm(-s)} under the ground`);
          });
      }
      for (const h of C.hits) {
        const most = L.ratInto[h.what] ?? L.ratInto.other;
        if (h.deep > most && !h.seen) book.skip(HARMLESS.unseen);
        else if (h.deep > most)
          book.add(n, 'through', id + h.what, h.deep / most, `${id} (${h.part}, ${C.act}) goes ${mm(h.deep)} into the ${h.what}`);
      }
    }
    for (const id of Object.keys(b.rats))
      if (!f.rats[id] && b.rats[id].seen && !veil) book.add(n, 'appear', id, 2, `${id} vanishes within the picture`);

    // ── door, roofs, things
    const swing = Math.abs(f.door - b.door);
    if (swing > L.thing.door) book.add(n, 'jump', 'door', swing / L.thing.door, `the door leaf jumps ${(swing * DEG).toFixed(0)} degrees`);
    if (f.doorOpen !== b.doorOpen) {
      const dr = { x: -2.233, z: 0.1162, l: 0.23 },
        leaf = p => {
          let least = 9;
          for (let k = 0; k <= 10; k++)
            for (let y = 0.89; y <= 1.09; y += 0.02)
              least = Math.min(least, far(p, [dr.x + Math.sin(f.door) * dr.l * (k / 10), y, dr.z - Math.cos(f.door) * dr.l * (k / 10)]));
          return least;
        },
        near = Math.min(9, ...f.hands.filter(Boolean).flatMap(h => [0, 1, 2, 3, 4].map(k => leaf(at3(h.tips, k)))));
      if (near > 0.045)
        book.add(
          n,
          'touch',
          'door',
          near / 0.045,
          `the door ${f.doorOpen ? 'opens' : 'shuts'} by itself: ${near > 8 ? 'no hand is up' : `the nearest fingertip is ${cm(near)} from it`}`,
        );
      if (f.doorOpen && !heard(frames, n, /^door/, 4)) book.add(n, 'silent', 'door', 1, 'the door opens without a sound');
    }
    if (!f.door && b.door && !heard(frames, n, /^doorShut/, 4)) book.add(n, 'silent', 'door', 1, 'the door falls into its frame without a sound');
    for (const [id, m] of Object.entries(f.move)) {
      const o = b.move[id];
      if (o && Math.abs(m[0] - o[0]) > L.thing.lid) book.add(n, 'jump', `lid ${id}`, Math.abs(m[0] - o[0]) / L.thing.lid, `the roof of ${id} jumps`);
    }
    if (f.items) {
      const was = new Map(items[n - 1].map(i => [i[0], i]));
      for (const i of f.items) {
        const o = was.get(i[0]),
          name = `${i[1]} ${i[0]}`;
        if (i.slice(3, 7).some(x => x === null || !Number.isFinite(x))) book.add(n, 'place', name, 9, `${name} has no place`);
        if (!o) continue;
        const d = far(i.slice(3, 6), o.slice(3, 6));
        if (d > L.thing.speed / 60 && veil) book.skip(veil);
        else if (d > L.thing.speed / 60) book.add(n, 'jump', name, (d * 60) / L.thing.speed, `the ${name} jumps ${cm(d)}`);
        // (What is still falling into a bowl is not in it yet, and a bottle is filled out of sight.)
        const way = g => (i[1] === 'foodBowl' ? (g.move[i[0]]?.[2] ?? 0) : 0),
          more = i[7] - way(f) - o[7] + way(b);
        if (Math.abs(more) > L.thing.amount && i[1] !== 'nesting' && !(i[1] === 'waterBottle' && more > 0))
          book.add(
            n,
            'amount',
            name,
            Math.abs(more) / L.thing.amount,
            `the ${i[1]} ${more > 0 ? 'fills' : 'empties'} by ${Math.abs(more).toFixed(0)} in one step`,
          );
      }
      if (new Set(f.items.map(i => i[0])).size < f.items.length) book.add(n, 'place', 'twice', 9, 'an item is there twice');
    }

    // ── sounds and buttons
    for (const e of E) {
      if (e[0] === 'press') answer(frames, prompts, n, e, book);
      if (e[0] === 'vain') book.add(n, 'vain', e[2], 1, `waited ${e[1]} in vain for ${e[2]}`);
      if (e[0] === 'sound' && e[2] && !veil) source(f, items, n, e, book);
    }
    // A rat set down is heard, or at least its paws are.
    for (const id in f.rats)
      if (
        b.rats[id]?.where === 'hand' &&
        !/hand|shoulder/.test(f.rats[id].where) &&
        !veil &&
        !heard(frames, n, /^(step|land|place|rustle)$/, 20, f.rats[id].p)
      )
        book.add(n, 'silent', id, 1, `${id} is set down without a sound`);
  });
  treats(frames, items, book);
  book.all.sort((x, y) => x.from - y.from);
  return { findings: book.all, left: [...book.left] };
}

function heard(frames, n, id, within, at = null) {
  for (let k = Math.max(0, n - 4); k <= Math.min(frames.length - 1, n + within); k++)
    for (const e of frames[k].ev ?? []) if (e[0] === 'sound' && id.test(e[1]) && (!at || (e[2] && far(e[2], at) < 0.15))) return true;
  return false;
}
/** Things stand on what they are put on and are held as high as this over it (m): their sound comes from below. */
const TALL = 0.2;
const HAND_MADE = /^(treat|pour|water|switch|lidOpen|lidShut|tap|place|lift|clicker)$/,
  RAT_MADE = /^(step|chew|brux|squeak|squeal|chirp|sniff|scratch|lap|bottle|dig|land|sneeze|lever|groom|gnaw|wheel)$/;
/** Is what makes this sound where it comes from? */
function source(f, items, n, [, id, at], book) {
  const L = LIMITS.heard,
    rats = Object.values(f.rats),
    rat = Math.min(9, ...rats.flatMap(r => Array.from({ length: r.j.length / 3 }, (_, k) => far(at3(r.j, k), at)))),
    off = q => far(q, [at[0], /^(lift|place|pour)$/.test(id) ? Math.min(Math.max(q[1], at[1]), at[1] + TALL) : at[1], at[2]]),
    hand = Math.min(
      9,
      ...f.hands
        .filter(Boolean)
        .flatMap(h => [
          off(h.w),
          ...[0, 1, 2, 3, 4].map(k => off(at3(h.tips, k))),
          ...Array.from({ length: h.j.length / 3 }, (_, k) => off(at3(h.j, k))),
        ]),
    );
  if (HAND_MADE.test(id) && hand > L.hand && !(id === 'treat' && rat < L.rat))
    book.add(
      n,
      'touch',
      `sound ${id}`,
      Math.min(9, hand / L.hand),
      `the sound "${id}" comes from where no hand is (${hand > 8 ? 'none is up' : `the nearest is ${cm(hand)} away`})`,
    );
  // (A wall of the maze lands on the board without any rat.)
  const wall =
    id === 'land' && [...items[n], ...items[Math.max(0, n - 1)]].some(i => i[1] === 'mazeWall' && Math.hypot(i[3] - at[0], i[5] - at[2]) < 0.03);
  if (RAT_MADE.test(id) && !wall && rat > (id === 'wheel' ? L.wheel : L.rat))
    book.add(n, 'touch', `sound ${id}`, Math.min(9, rat / L.rat), `the sound "${id}" comes from where no rat is (the nearest is ${cm(rat)} away)`);
}
/** Something has to follow a button. */
function answer(frames, prompts, n, [, text, there], book) {
  if (!there) return void book.add(n, 'button', text, 1, `the button ${text} was not there to be pressed`);
  // (The press comes before the step whose number it bears.)
  const b = frames[n - 1],
    key = f => JSON.stringify([f.mode, f.busy, f.tool, f.holding, f.shoulder, f.placing, f.doorOpen, f.laid, f.stock]);
  for (let k = n; k < Math.min(frames.length, n + LIMITS.answer * 60); k++) {
    const f = frames[k];
    if (
      key(f) !== key(b) ||
      f.items ||
      (f.prompts && k > n) ||
      f.ev?.some(e => /^(toast|alert|disturb)$/.test(e[0]) || (e[0] === 'sound' && !RAT_MADE.test(e[1])))
    )
      return;
  }
  if (frames.length > n + LIMITS.answer * 60) book.add(n, 'button', text, 1, `the button "${text}" does nothing for ${LIMITS.answer} s`);
}
/** A treat is in one place at a time: between fingers, in paws, or lying there; and it does not get from one to the other without having been there. */
function treats(frames, items, book) {
  const where = (f, n) => [
    ...f.hands.flatMap((h, i) => (h?.prop === 'treat' ? [{ who: `the ${SIDE[i]}`, at: h.propAt, seen: h.seen > 0 }] : [])),
    ...Object.entries(f.rats).flatMap(([id, r]) =>
      r.carries === 'treat' && r.carriesAt ? [{ who: id, at: r.carriesAt, seen: r.seen, rat: r }] : [],
    ),
    ...(f.prize ? [{ who: 'in the bowl of the maze', at: f.prize, seen: true, lies: true }] : []),
    ...items[n].filter(i => i[1] === 'treat').map(i => ({ who: i[0], at: i.slice(3, 6), seen: true, lies: true })),
  ];
  const since = new Map(),
    passed = new Set();
  let was = where(frames[0], 0);
  for (let n = 1; n < frames.length; n++) {
    const f = frames[n],
      now = where(f, n),
      gone = was.filter(t => !now.some(u => u.who === t.who)),
      come = now.filter(t => !was.some(u => u.who === t.who)),
      veil = f.dark || frames[n - 1].dark;
    for (const t of come) since.set(t.who, n);
    for (const t of gone) {
      // Taken over by somebody within a breath?
      let next = null,
        k = n - 1;
      while (!next && ++k < Math.min(frames.length, n + 4))
        next =
          where(frames[k], k)
            .filter(u => u.who !== t.who && (since.get(u.who) ?? n) >= n)
            .sort((x, y) => far(x.at, t.at) - far(y.at, t.at))[0] ?? null;
      if (next && far(next.at, t.at) < 0.2) {
        const d = far(next.at, t.at);
        passed.add(`${next.who} ${k}`);
        since.set(next.who, k);
        if (d > LIMITS.thing.hop) book.add(n, 'jump', 'treat', d / LIMITS.thing.hop, `the treat jumps ${cm(d)} from ${t.who} to ${next.who}`);
        if (k > n)
          book.add(n, 'lost', 'treat', 1, `the treat is nowhere for ${k - n} step${k > n + 1 ? 's' : ''} on its way from ${t.who} to ${next.who}`);
        continue;
      }
      if (veil || !t.seen) book.skip(veil ? HARMLESS.veil : HARMLESS.unseen);
      else if (t.rat) {
        const ate = (n - (since.get(t.who) ?? 0)) / 60;
        if (ate < LIMITS.bite)
          book.add(n, 'lost', t.who, 2, `the treat vanishes from the paws of ${t.who} after ${ate.toFixed(1)} s (${frames[n].rats[t.who]?.act})`);
      } else if (t.lies) {
        const eater = Object.entries(f.rats).some(([, r]) => /eat|sniff|fetch|carry/.test(r.act) && far(r.p, t.at) < 0.16);
        if (!eater) book.add(n, 'lost', t.who, 2, `the treat ${t.who} that lay there vanishes, and no rat is at it`);
      } else book.add(n, 'lost', t.who, 2, `the treat vanishes from the fingers of ${t.who} within the picture`);
    }
    for (const t of come) {
      if (passed.has(`${t.who} ${n}`) || veil) continue;
      if (t.rat) book.add(n, 'lost', `${t.who} new`, 2, `a treat appears in the paws of ${t.who} out of nothing`);
      else if (t.lies) {
        const near = Math.min(9, ...f.hands.filter(Boolean).flatMap(h => [0, 1, 2, 3, 4].map(k => far(at3(h.tips, k), t.at))));
        if (near > 0.06)
          book.add(
            n,
            'lost',
            `${t.who} new`,
            2,
            `a treat (${t.who}) lies there out of nothing: ${near > 8 ? 'no hand is up' : `the nearest finger is ${cm(near)} away`}`,
          );
      } else if (t.seen) book.add(n, 'lost', `${t.who} new`, 1.5, `a treat appears between the fingers of ${t.who} within the picture`);
      else book.skip(HARMLESS.unseen);
    }
    was = now;
  }
}

export const line = f => {
  const n = f.from === f.to ? `#${f.from}` : `#${f.from}-${f.to}`;
  return `${(f.from / 60).toFixed(2).padStart(7)} s  ${n.padEnd(12)} ${f.kind.padEnd(8)} ${f.text}${f.steps > 1 ? ` (worst of ${f.steps} steps, #${f.worst})` : ''}`;
};

/** What happened, step by step, in words: only what changes is said. */
export function story(frames) {
  const out = [];
  let last = {};
  frames.forEach((f, n) => {
    const say = t => out.push(`${(n / 60).toFixed(2).padStart(7)} s  #${String(n).padEnd(6)} ${t}`),
      now = {
        mode: f.mode,
        hands: f.busy ? 'busy' : 'free',
        tool: f.tool,
        holds: `${f.holding ?? 'nobody'}${f.holding ? ` (${f.hold})` : ''}`,
        shoulder: f.shoulder,
        door: f.doorOpen ? 'open' : 'shut',
        right: f.hands[0] ? `${f.hands[0].pose}${f.hands[0].prop ? ` + ${f.hands[0].prop}` : ''}` : 'down',
        left: f.hands[1] ? `${f.hands[1].pose}${f.hands[1].prop ? ` + ${f.hands[1].prop}` : ''}` : 'down',
        ...Object.fromEntries(
          Object.entries(f.rats).map(([id, r]) => [
            id,
            `${r.act} in ${r.where}${r.mode === 'ground' ? '' : ` (${r.mode})`}${r.carries ? ` with a ${r.carries}` : ''}`,
          ]),
        ),
      };
    const d = Object.entries(now).filter(([k, v]) => last[k] !== v);
    if (d.length) say(d.map(([k, v]) => `${k}: ${v}`).join(', '));
    last = now;
    if (f.prompts) say(`offered: ${f.prompts.join(' | ') || 'nothing'}`);
    for (const e of f.ev ?? [])
      if (e[0] !== 'sound' || !/^(step|sniff|chew|wheel|dig|scratch|brux|lap)$/.test(e[1]))
        say(e.map(x => (Array.isArray(x) ? `(${x.map(y => y.toFixed(2))})` : x)).join(' '));
  });
  return out.join('\n');
}
