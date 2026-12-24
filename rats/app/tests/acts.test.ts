import { Quaternion, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { ADULT, SCENARIOS, setAct, step, STEP } from '../lab/anim.drive';
import { Doll } from './bodykit';

/** Two of them, or one, in a scenario of the lab page, looked at in every frame. */
function watch(name: string, seconds: number, each: (t: number, a: Doll, b: Doll | null) => void): void {
  const sc = SCENARIOS[name]!,
    a = new Doll(),
    b = sc.partner ? new Doll(undefined, 82) : null,
    s = { a: a.rt, b: b?.rt ?? null };
  const tick = (): void => {
    a.tick(b?.view ?? null);
    b?.tick(a.view);
  };
  for (let i = 0; i < 60; i++) {
    step(a.rt, 0, 0);
    if (b) step(b.rt, 0, 0);
    tick();
  }
  sc.start(s as never);
  for (let i = 0; i < seconds / STEP; i++) {
    if (sc.run) sc.run(s as never, i * STEP);
    else step(a.rt, 0, 0);
    if (b) step(b.rt, 0, 0);
    tick();
    each(i * STEP, a, b);
  }
}
const teeth = (d: Doll): Vector3 => d.world('head', [0, 0.0243, 0.0966]);

describe('what a rat does, seen for a while', () => {
  it('drinks: six or seven laps a second with the ball on its tongue, and a look round between bouts', () => {
    let laps = 0,
      busy = 0,
      was = 0,
      away = 0,
      nod = 0;
    const ball = new Vector3(0, 0.086, 0.125),
      ys: number[] = [];
    const d = new Doll();
    setAct(d.rt, 'drink', { look: ball });
    for (let i = 0; i < 20 / STEP; i++) {
      step(d.rt, 0, 0);
      d.tick();
      if (i < 60) continue;
      const lick = d.out.morphs.lick!,
        far = teeth(d).distanceTo(ball);
      ys.push(teeth(d).y);
      if (ys.length > 10) ys.shift();
      if (far < 0.009) {
        busy += STEP;
        nod = Math.max(nod, Math.max(...ys) - Math.min(...ys));
        if (lick > 0.95 && was <= 0.95) {
          laps++;
          // The tip of the tongue is under the ball, not beside it or in the air.
          const tip = d.world('jaw', [0, 0.0262, 0.1022]).sub(ball);
          expect(tip.length()).toBeLessThan(0.0075);
          expect(tip.y).toBeLessThan(0);
          expect(d.bones.jaw!.quaternion.x).toBeGreaterThan(0.06);
        }
      }
      if (far > 0.016) away += STEP;
      was = lick;
    }
    expect(laps / busy).toBeGreaterThan(5.6);
    expect(laps / busy).toBeLessThan(7.6);
    expect(nod).toBeGreaterThan(0.001);
    expect(away).toBeGreaterThan(0.8);
    expect(away).toBeLessThan(7);
  });

  it('drinks with its front held up by something, whatever its size: hands on the ground, or its weight over its hind feet', () => {
    for (const scale of [1.2, 1, 0.9, 0.84, 0.76, 0.66, 0.58]) {
      const d = new Doll({ ...ADULT, scale }),
        ball = new Vector3(0, 0.087, 0.086 * Math.min(1, scale));
      setAct(d.rt, 'drink', { look: ball });
      let near = 0;
      for (let i = 0; i < 12 / STEP; i++) {
        step(d.rt, 0, 0);
        d.tick();
        if (i < 60) continue;
        if (teeth(d).distanceTo(ball) < 0.0095) near++;
        if (Math.min(d.world('fingers_l').y, d.world('fingers_r').y) < 0.008 * scale) continue;
        // Middle of the trunk, a little forward of it for the head.
        const weight = d.world('pelvis').lerp(d.world('spine4'), 0.6).z;
        expect(weight, `size ${scale}: weight before its toes`).toBeLessThan(Math.max(d.world('toes_l').z, d.world('toes_r').z) + 0.012);
      }
      expect(near / 660, `size ${scale}: share of the time at the spout`).toBeGreaterThan(0.5);
    }
  });

  it('grooms a friend: nibbles its way along the back with a paw on it, and the friend melts', () => {
    let lo = 9,
      hi = -9,
      bites = 0,
      was = 0,
      rests = 0,
      looks = 0,
      lids = 0,
      low = 0;
    const stood = new Doll();
    stood.tick();
    const tall = stood.world('spine4').y,
      q = new Quaternion();
    let tilt = 0,
      chest: Vector3 | null = null;
    watch('allogroom', 16, (t, a, b) => {
      if (t < 3) return;
      looks++;
      // (A hand that let go once hauled the whole rat up and down again within four frames.)
      const now = a.world('spine4');
      if (chest) expect(now.distanceTo(chest), `chest at ${t.toFixed(2)} s`).toBeLessThan(0.005);
      chest = now;
      const nape = b!.world('head'),
        way = b!.world('pelvis').sub(nape).normalize(),
        along = teeth(a).sub(nape).dot(way),
        jaw = a.bones.jaw!.quaternion.x;
      lo = Math.min(lo, along);
      hi = Math.max(hi, along);
      if (jaw > 0.06 && was <= 0.06) bites++;
      was = jaw;
      const flesh = b!.rt.flesh!;
      let near = 9;
      for (const h of ['fingers_l', 'fingers_r']) {
        const p = a.world(h);
        if (p.y < 0.02) continue;
        for (let k = 0; k < 28; k += 4) near = Math.min(near, Math.hypot(p.x - flesh[k]!, p.y - flesh[k + 1]!, p.z - flesh[k + 2]!) - flesh[k + 3]!);
      }
      if (near < 0.012) rests++;
      lids += b!.out.morphs.blinkL;
      low += tall - b!.world('spine4').y;
      tilt = Math.max(tilt, Math.abs(new Vector3(1, 0, 0).applyQuaternion(b!.bones.head!.getWorldQuaternion(q)).y));
    });
    expect(hi - lo).toBeGreaterThan(0.03);
    expect(bites / 13).toBeGreaterThan(3);
    expect(rests / looks).toBeGreaterThan(0.6);
    expect(lids / looks).toBeGreaterThan(0.45);
    expect(low / looks).toBeGreaterThan(0.008);
    expect(tilt).toBeGreaterThan(0.2);
  });

  it('is never a still picture for two seconds while it is awake', () => {
    // (Asleep it breathes and dreams; frozen in fear it is meant to be one.)
    const calm = [
      'idle',
      'sniff',
      'rest',
      'brux',
      'flop',
      'nurse',
      'drink',
      'eat',
      'eatBowl',
      'allogroom',
      'peek',
      'stand',
      'rearUp',
      'beg',
      'chew',
      'held',
    ];
    for (const name of calm) {
      const heads: Vector3[] = [],
        ways: Quaternion[] = [],
        jaws: number[] = [];
      watch(name, 9, (t, a) => {
        if (t < 1) return;
        heads.push(a.world('head').sub(a.root.position));
        ways.push(a.bones.head!.getWorldQuaternion(new Quaternion()));
        jaws.push(a.bones.jaw!.quaternion.x);
      });
      const n = Math.round(2 / STEP);
      for (let i = 0; i + n < heads.length; i += 10) {
        let moved = 0;
        for (let j = i; j < i + n; j++)
          moved = Math.max(
            moved,
            heads[j]!.distanceTo(heads[i]!) / 0.0012 + ways[j]!.angleTo(ways[i]!) / 0.03 + Math.abs(jaws[j]! - jaws[i]!) / 0.03,
          );
        expect(moved, `${name} from ${(1 + i * STEP).toFixed(1)} s`).toBeGreaterThan(1);
      }
    }
  });
});
