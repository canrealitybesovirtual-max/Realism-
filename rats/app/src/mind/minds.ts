import { Vector3 } from 'three';
import {
  LIVE_SPEED,
  SNEEZE,
  type GameState,
  type Lesson,
  type MazeNews,
  type MazeRun,
  type Minds,
  type RatId,
  type RatRuntime,
  type Stimulus,
} from '../core/types';
import { Agent, TREAT, type Script } from './agent';
import { stayInView, think } from './choice';
import { findRoom, lookAhead, separate } from './crowd';
import { describe } from './describe';
import { Hub, type Deps } from './hub';
import type { CueTrick } from './learning';
import { centre, MazeMap, runMaze } from './maze';
import { knowHome } from './memory';
import { drift, settleMood } from './needs';
import { bedOf } from '../sim/diary';
import { askedOff, bringIn, emitScents, grabbed, hear, robbed, sense, settledIn, uncovered, unstick } from './senses';
import { growTogether } from './social';
import { answer, appetite, isCue, lesson, paid, record, timed } from './training';
import { did, enjoyTreat, gain, inHand, lose, onShoulder, setDown, stroked } from './trust';
import { clamp, ease } from './util';

export type { Deps } from './hub';
export const createMinds = (deps: Deps): Minds => new RatMinds(deps);
const UP = new Vector3(0, 1, 0),
  p = new Vector3(),
  f = new Vector3();
const MAX_RUNS = 240;
/** A new game begins in this span (biological seconds since midnight of the first day); how long one rat then stays in view (s), and until when at most. */
const FIRST_EVENING = [17.4 * 3600, 17.6 * 3600] as const,
  WELCOME = 240,
  BEDTIME = 19.5 * 3600;
/** Hunger, tiredness and moods move slowly: each rat's are brought up to date every fourth step. */
const SLOW = 4;
/** From one stroke to the next a hand goes back through the air: so long it still feels stroked (s). */
const BETWEEN = 1.2;

class RatMinds implements Minds {
  readonly runtimes = new Map<RatId, RatRuntime>();
  mazeRat: RatId | null = null;
  readonly soFar = { length: 0, errors: 0 };
  private readonly hub: Hub;
  private version = -1;
  private tick = 0;
  private wasLive = true;
  private readonly map = new MazeMap();
  private homeAt = new Map<RatId, [number, number, number]>();
  private readonly held = new Map<RatId, { pos: Vector3; at: number; steady: number; yaw: number | null }>();
  private readonly strokes = new Map<RatId, { at: number; good: number; bad: number }>();
  constructor(deps: Deps) {
    this.hub = new Hub(deps);
    // Noises of the house reach the rats too; those you make on purpose also come as stimuli and count once.
    deps.bus.on('sound', e => {
      if (!e.pos) return;
      const what = e.id === 'door' ? 'door' : e.id === 'footfall' ? 'step' : e.id === 'squeal' ? 'squeak' : e.id === 'pour' ? 'rustle' : null;
      if (what)
        this.stimulus({
          kind: 'sound',
          what,
          loud: e.id === 'squeal' ? 0.7 : 0.45 * e.gain,
          pos: new Vector3(...e.pos),
          byPlayer: e.id !== 'squeal',
        });
    });
    deps.bus.on('disturb', e => {
      // Only knocked on so far, because somebody sits up there.
      const sitter = e.asked && this.hub.agents.get(e.asked.rat);
      if (e.asked) {
        if (sitter) askedOff(sitter, new Vector3(...e.asked.to));
      } else if (e.robbed) for (const id of e.robbed) robbed(this.hub.agents.get(id), new Vector3(...e.pos));
      else if (e.open) for (const a of this.hub.list) uncovered(a, p.set(...e.pos));
    });
  }

  // ─────────────────────────────── who is there
  sync(state: GameState): void {
    const { hub } = this;
    hub.state = state;
    for (const a of [...hub.list])
      if (state.rats[a.id] !== a.rat) {
        a.drop();
        a.leave();
        hub.agents.delete(a.id);
        hub.list.splice(hub.list.indexOf(a), 1);
        this.runtimes.delete(a.id);
        this.held.delete(a.id);
        this.strokes.delete(a.id);
        if (this.mazeRat === a.id) this.mazeRat = null;
      }
    for (const id in state.rats) {
      if (hub.agents.has(id)) continue;
      const rat = state.rats[id]!;
      // Nobody is in your hands or half way through a maze when a game is taken up again.
      if (!hub.nav(rat.where) || rat.where === 'maze') {
        rat.where = 'cage';
        const n = state.items.find(i => i.kind === 'nestBox' && i.zone === 'cage');
        if (n) rat.pos = [n.x, n.y, n.z];
      }
      const a = new Agent(hub, rat);
      hub.agents.set(id, a);
      hub.list.push(a);
      this.runtimes.set(id, a.rt);
      delete state.marks[bedOf(id)];
      if (hub.world.project(a.body.pos, a.zone, hub.hit)) a.place(hub.hit.pos, hub.hit.normal);
      unstick(a);
      findRoom(a, state.time.bio - rat.acquired < 60 ? 0.05 : 0.022);
      knowHome(a);
      if (state.time.bio - rat.acquired > 3 * 3600 || rat.source === 'bred') settledIn(a);
      record(a);
      if (a.days > 14 && a.needs.sleep > 0.5) a.needs.sleep = Math.min(a.needs.sleep, 0.9);
    }
    // A new game: whoever sits down to watch finds at least one of them out and about.
    const { bio } = state.time;
    if (!hub.host.until && bio > FIRST_EVENING[0] && bio < FIRST_EVENING[1] && hub.list.length) {
      const nerve = (a: Agent): number => a.trust + 0.1 * a.rat.personality.bold;
      hub.host.id = hub.list.reduce((x, y) => (nerve(y) > nerve(x) ? y : x)).id;
      hub.host.until = hub.clock + WELCOME;
    }
  }
  private changed(state: GameState): boolean {
    let n = 0;
    for (const id in state.rats) {
      n++;
      const a = this.hub.agents.get(id);
      if (!a || a.rat !== state.rats[id]) return true;
    }
    return n !== this.hub.list.length;
  }

  // ─────────────────────────────── one step
  step(dt: number, bioDt: number, state: GameState): void {
    if (!(dt > 0)) return;
    this.busy = true;
    try {
      this.live(dt, bioDt, state);
    } finally {
      this.busy = false;
    }
    if (this.waiting.length) {
      for (let i = 0; i < this.waiting.length; i++) this.take(this.waiting[i]!);
      this.waiting.length = 0;
    }
  }
  /** Now and then every rat sneezes; one with a cold every few minutes, and more and more. It draws breath, and then one hears it. */
  private sneeze(a: Agent, dt: number): void {
    const { hub } = this,
      { illness } = a.rat,
      was = a.rt.sneeze ?? Infinity;
    if (was < SNEEZE && was + dt >= SNEEZE) hub.sound('sneeze', a.body.pos, 0.8, 1 + 0.4 * clamp(1 - a.size));
    const often = (illness?.kind === 'respiratory' ? 1 + 120 * illness.severity : 1) * (hub.state.housing.beddingClean < 0.25 ? 3 : 1);
    a.rt.sneeze = hub.rng() < (dt / 2400) * often && a.days > 14 && was > 2 ? 0 : was + dt;
  }
  private live(dt: number, bioDt: number, state: GameState): void {
    const { hub } = this;
    hub.state = state;
    if (this.changed(state)) this.sync(state);
    const live = state.time.speed <= LIVE_SPEED;
    if (!live && this.wasLive) for (const a of hub.list) a.borrowNeeds();
    this.wasLive = live;
    hub.step(dt, bioDt, live);
    // Above 60x the rats act out an ordinary evening while the days fly by.
    const bio = live ? bioDt : dt * 60;
    this.tick++;
    if (hub.world.version !== this.version) {
      this.version = hub.world.version;
      for (const a of hub.list) unstick(a);
    }
    if (this.tick % 12 === 0) emitScents(hub, dt * 12);
    for (let i = 0; i < hub.list.length; i++) {
      const a = hub.list[i]!,
        B = a.body;
      B.prevPos.copy(B.pos);
      B.prevUp.copy(B.up);
      B.prevFwd.copy(B.fwd);
      a.ageGaze();
      if (a.passing > 0) a.passing -= dt;
      // The slow things of the body, in turns: a quarter of the rats each step.
      if ((this.tick + i) % SLOW === 0) {
        drift(a, dt * SLOW, bio * SLOW);
        settleMood(a, dt * SLOW);
        a.full = Math.max(0, a.full - (dt / 1500 + bio / 5400) * SLOW);
        a.heldFor = Math.max(0, a.heldFor - (bio / 6) * SLOW);
      }
      if ((this.tick + i * 5) % 15 === 0) {
        sense(a, dt * 15);
        bringIn(a);
        a.learner.tick(hub.clock);
        a.reshape();
      }
      if (hub.nav(a.zone) && (a.idle || hub.clock > a.thinkAt)) {
        a.thinkAt = hub.clock + hub.rng.range(0.45, 0.8);
        think(a);
        if (a.id === hub.host.id && hub.clock < hub.host.until && state.time.bio > FIRST_EVENING[0] && state.time.bio < BEDTIME) stayInView(a);
      }
      a.run(dt, bio);
      a.mover.clear = a.mover.busy ? lookAhead(a, dt) : 1;
      if (B.mode === 'held' || B.mode === 'ride') this.carry(a, dt);
      else if (B.mode !== 'wheel') a.mover.step(dt);
      a.rt.leap = a.mover.leaping;
      if ((this.tick + i * 7) % 7200 === 0) {
        a.learner.forget(state.time.bio);
        record(a);
      }
      this.sneeze(a, dt);
    }
    separate(hub, dt);
    if (live && this.tick % 60 === 0) for (const a of hub.list) growTogether(a, bioDt * 60);
    for (const a of hub.list) {
      const q = a.rat.pos,
        B = a.body;
      q[0] = B.pos.x;
      q[1] = B.pos.y;
      q[2] = B.pos.z;
      a.rat.yaw = Math.atan2(B.fwd.x, B.fwd.z);
    }
  }

  /** In the hand or on the shoulder: wherever you hold it. */
  private carry(a: Agent, dt: number): void {
    const { hub } = this,
      h = this.held.get(a.id),
      B = a.body,
      you = hub.player.pos;
    if (!h) return;
    // On the shoulder (your right one) it looks where you look; in the hand it looks at you, unless you turn it.
    if (B.mode === 'ride' && hub.clock - h.at > 0.25) h.pos.set(you.x, you.y - 0.2, you.z);
    if (h.yaw !== null) f.set(Math.sin(h.yaw), 0, Math.cos(h.yaw));
    else {
      f.subVectors(h.pos, you).setY(0);
      if (f.lengthSq() < 1e-4) f.copy(B.fwd);
      if (B.mode === 'ride') f.set(f.z, 0, -f.x);
      else f.negate();
    }
    const k = 1 - Math.exp(-dt * 18),
      speed = h.pos.distanceTo(B.pos);
    B.pos.lerp(h.pos, k);
    B.up.lerp(UP, 1 - Math.exp(-dt * 7)).normalize();
    f.normalize();
    if (h.yaw !== null) B.fwd.copy(f);
    else {
      if (f.dot(B.fwd) < -0.95) f.x += 0.4;
      B.fwd.lerp(f, 1 - Math.exp(-dt * 7));
    }
    B.fwd.addScaledVector(B.up, -B.fwd.dot(B.up));
    if (B.fwd.lengthSq() < 1e-5) B.fwd.set(0, 0, 1);
    B.fwd.normalize();
    B.speed = B.turn = B.vy = 0;
    B.surface = 'skin';
    a.heldFor = Math.min(3600, a.heldFor + dt);
    a.metAt = hub.clock;
    const calm = clamp(h.steady) * (1 - clamp(speed * 4));
    a.calm(dt * 0.05 * calm);
    if (a.fear < 0.4) {
      gain(a, dt * 0.0011 * calm);
      a.rt.mood.joy = ease(a.rt.mood.joy, 0.3 + 0.6 * a.trust, dt, 12);
      a.needs.company = clamp(a.needs.company - dt * 0.002 * a.trust * hub.tempo);
    } else if (h.steady < 0.4) a.startle(Math.min(0.9, a.fear + dt * 0.3));
  }

  // ─────────────────────────────── what you do to them
  private readonly heard: Record<string, number> = {};
  private noise(what: Parameters<typeof hear>[1], loud: number, at: Vector3, byPlayer: boolean): void {
    const { hub } = this;
    if (hub.clock - (this.heard[what] ?? -9) < (what === 'step' ? 0.6 : 0.25)) return;
    this.heard[what] = hub.clock;
    for (const a of hub.list) hear(a, what, loud, at, byPlayer);
  }

  /** News that comes while the rats are being moved waits until all of them have had their turn. */
  private busy = false;
  private readonly waiting: Stimulus[] = [];
  stimulus(s: Stimulus): void {
    if (this.busy) this.waiting.push('pos' in s ? { ...s, pos: s.pos.clone() } : { ...s });
    else if (this.hub.state) this.take(s);
  }
  private take(s: Stimulus): void {
    const { hub } = this,
      now = hub.clock;
    switch (s.kind) {
      case 'sound':
        this.noise(s.what, s.loud, s.pos, s.byPlayer);
        break;
      case 'light': {
        if (s.level - hub.light > 0.35)
          for (const a of hub.list)
            if (hub.nav(a.zone) && a.cover < 0.8 && a.days > 15) {
              a.startle(0.12 + 0.12 * (1 - a.trust));
              if (!a.asleep) a.gaze(a.hub.player.pos, 0.8);
            }
        hub.light = s.level;
        break;
      }
      case 'offer': {
        const o = hub.offer;
        if (!s.what) {
          o.active = false;
          break;
        }
        const fresh = !o.active;
        if (fresh) {
          o.since = now;
          o.speed = 0;
          o.last.copy(s.pos);
        }
        const gap = now - o.seen;
        if (!fresh && gap > 1e-4) o.speed = ease(o.speed, Math.min(3, o.last.distanceTo(s.pos) / gap), gap, 0.12);
        // The treat coming into view right after something was done is good news already.
        if (s.what === 'treat' && (fresh || o.what !== 'treat'))
          for (const a of hub.list) if (a.trust > 0.2 && !a.asleep && a.body.pos.distanceTo(s.pos) < 0.7) a.learner.glimpse(now, appetite(a));
        o.what = s.what;
        o.active = true;
        o.seen = now;
        o.pos.copy(s.pos);
        o.last.copy(s.pos);
        if (s.open) o.open.copy(s.open);
        else o.open.set(0, 0, 0);
        break;
      }
      case 'cue':
        if (isCue(s.trick)) this.cue(s.trick, s.pos, s.to ?? null);
        break;
      case 'click':
        for (const a of hub.list) {
          if (a.days < 21 || a.asleep || a.body.pos.distanceTo(s.pos) > 3.5) continue;
          a.clickAt = now;
          timed(a, 'click');
          a.learner.click(now);
          a.clickedAt = a.learner.mem.click > 0.2 ? now : -1e9;
          hear(a, 'clicker', 0.35 * (1 - a.learner.mem.click), s.pos, true);
          if (a.learner.mem.click > 0.25) {
            a.gaze(s.pos, 1.5);
            a.rt.mood.joy = clamp(a.rt.mood.joy + 0.08);
          }
        }
        break;
      case 'treat': {
        const a = hub.agents.get(s.ratId);
        if (!a) break;
        const v = appetite(a);
        paid(a, v);
        gain(a, 0.022);
        did(a, 'took');
        a.bored = Math.max(0, a.bored - 0.12);
        if (a.hold < 3) {
          a.begin('treated', 2, this.treated(a));
          // (In its teeth from the first moment, also while it still thinks where to go with it.)
          a.take('treat', TREAT);
          a.set('carry', { power: 0.6 });
        }
        break;
      }
      case 'stroke':
        this.stroke(s, now);
        break;
      case 'grab': {
        const a = hub.agents.get(s.ratId);
        if (!a) break;
        this.wakeFrom(a);
        a.rat.where = 'hand';
        grabbed(a, s.gentle);
        this.hold(a, a.body.pos, 1, null);
        a.begin('held', 3, inHand(a));
        a.body.mode = 'held';
        if (a.fear > 0.35 && hub.rng.chance(0.7)) hub.sound(s.gentle ? 'squeak' : 'squeal', a.body.pos, 0.5 + 0.5 * a.fear, 1.05);
        if (s.gentle) did(a, 'held');
        break;
      }
      case 'held': {
        const a = hub.agents.get(s.ratId);
        if (a && (a.body.mode === 'held' || a.body.mode === 'ride')) {
          this.hold(a, s.pos, s.steady, s.yaw ?? null);
          // Hands that say how it lies have it exactly there, in every frame that is drawn, even while time stands still.
          if (s.yaw !== undefined) this.lie(a.body, s.pos, s.yaw);
        }
        break;
      }
      case 'release': {
        const a = hub.agents.get(s.ratId);
        if (a) this.release(a, s.zone);
        break;
      }
    }
  }
  /** Who a signal is for, and who is in a state to answer it. */
  private cue(trick: CueTrick, pos: Vector3, to: RatId | null): void {
    const { hub } = this,
      o = hub.offer;
    let meant = to;
    if (!meant && o.active && trick !== 'come') {
      let near = 0.45;
      for (const a of hub.list) {
        const d = a.body.pos.distanceTo(o.pos);
        if (d < near) {
          near = d;
          meant = a.id;
        }
      }
    }
    for (const a of hub.list) {
      const mine = !meant || meant === a.id;
      if (a.days < 24 || a.hold === 3 || a.fear > 0.6 || a.body.pos.distanceTo(pos) > 2.6) continue;
      if (a.goal === 'treated') {
        if (mine) a.asked = { trick, pos: pos.clone(), at: hub.clock };
        continue;
      }
      if (a.asleep) {
        if (mine && a.trust > 0.5 && pos.distanceTo(a.body.pos) < 1.2) a.needs.sleep = Math.min(a.needs.sleep, 0.2);
        continue;
      }
      if (a.goal === 'flee' || (a.goal === 'hide' && a.wary > 0.4) || (a.duet && a.trust < 0.4)) continue;
      if (a.body.mode === 'wheel' && hub.rng.chance(mine ? 0.35 : 0.9)) continue;
      // Said to somebody else: ears up, and now and then it tries its luck.
      if (!mine && !hub.rng.chance(0.25)) {
        if (a.hold < 2) a.gaze(pos, 1.5);
        continue;
      }
      a.begin('cue', 2, answer(a, trick, pos, mine));
    }
  }
  /** Eating a treat, and then whatever was asked meanwhile. */
  private *treated(a: Agent): Script {
    a.asked = null;
    yield* enjoyTreat(a);
    const q = a.asked as Agent['asked'];
    a.asked = null;
    if (!q || this.hub.clock - q.at > 6) return;
    a.goal = 'cue';
    yield* answer(a, q.trick, q.pos);
  }
  /** Taken from the cage to the board, or home again, behind closed eyes. */
  private taken(a: Agent): void {
    // (What it was eating is eaten on the way, and does not fall out of its paws at the other end.)
    a.mouthful = 0;
    this.wakeFrom(a);
  }
  private wakeFrom(a: Agent): void {
    a.drop();
    a.leave();
    a.mover.phase = 'idle';
    if (this.mazeRat === a.id) this.mazeRat = null;
  }
  private hold(a: Agent, at: Vector3, steady: number, yaw: number | null): void {
    let h = this.held.get(a.id);
    if (!h) this.held.set(a.id, (h = { pos: new Vector3(), at: 0, steady: 1, yaw: null }));
    h.pos.copy(at);
    h.at = this.hub.clock;
    h.steady = steady;
    h.yaw = yaw;
  }
  private lie(B: Agent['body'], at: Vector3, yaw: number): void {
    B.pos.copy(at);
    B.prevPos.copy(at);
    B.fwd.set(Math.sin(yaw), 0, Math.cos(yaw)).projectOnPlane(B.up).normalize();
    B.prevFwd.copy(B.fwd);
  }
  private release(a: Agent, zone: GameState['rats'][string]['where']): void {
    const { hub } = this,
      B = a.body;
    a.drop();
    if (zone === 'shoulder') {
      a.rat.where = 'shoulder';
      B.mode = 'ride';
      if (!this.held.has(a.id)) this.hold(a, B.pos, 1, null);
      a.begin('ride', 3, onShoulder(a));
      return;
    }
    if (zone === 'hand') {
      a.rat.where = 'hand';
      B.mode = 'held';
      a.begin('held', 3, inHand(a));
      return;
    }
    a.rat.where = zone;
    this.held.delete(a.id);
    B.mode = 'ground';
    if (hub.world.project(B.pos, zone, hub.hit)) {
      p.copy(hub.hit.pos);
      if (p.distanceTo(B.pos) > 0.45) a.place(p, hub.hit.normal);
      else a.mover.settle(p, B.fwd, hub.hit.normal, 0.25 + p.distanceTo(B.pos));
    }
    settledIn(a);
    a.set('walk', { power: 0.4 });
    a.begin('setDown', 2, setDown(a));
    unstick(a);
  }

  private stroke(s: Extract<Stimulus, { kind: 'stroke' }>, now: number): void {
    const a = this.hub.agents.get(s.ratId);
    if (!a || a.days < 12) return;
    let k = this.strokes.get(a.id);
    if (!k) this.strokes.set(a.id, (k = { at: now, good: 0, bad: 0 }));
    const gap = now - k.at,
      dt = Math.min(gap, 0.1);
    if (gap > BETWEEN) k.good = k.bad = 0;
    k.at = now;
    // Slowly along the back or behind the ears; never the belly or the tail, never in a hurry.
    const slow = s.speed < 0.35,
      liked = (s.where === 'back' || s.where === 'head') && slow && a.trust + a.learner.usedTo('hand') * 0.15 > 0.28;
    a.metAt = now;
    const still = a.body.mode === 'held' || a.body.mode === 'ride';
    if (liked) {
      k.good += dt;
      gain(a, dt * 0.0022);
      a.learner.habituate('hand', dt * 0.02);
      a.calm(dt * 0.08);
      a.rt.mood.joy = clamp(a.rt.mood.joy + dt * (0.02 + 0.09 * a.trust));
      a.needs.company = clamp(a.needs.company - dt * 0.004 * a.trust);
      a.rat.handled += dt / 20;
      if (!still && a.hold < 2 && !a.asleep && k.good > 0.25)
        a.begin(
          'stroked',
          2,
          stroked(a, () => this.hub.clock - k.at > BETWEEN || k.bad > 0.6),
        );
    } else {
      k.bad += dt;
      lose(a, dt * (slow ? 0.0012 : 0.004));
      if (k.bad > 0.35) {
        k.bad = 0;
        a.startle(clamp(0.5 - 0.45 * a.trust));
        if (!still && a.hold < 3) {
          const away = new Vector3();
          a.begin(
            'moveOff',
            1,
            (function* (h: Hub) {
              away.copy(a.body.pos).addScaledVector(a.body.fwd, 0.14);
              if (h.world.project(away, a.zone, h.hit, 0.15)) yield* a.go(h.hit.pos, { gait: a.trust < 0.3 ? 'run' : 'trot' });
              yield* a.sniff(1);
            })(this.hub),
          );
        }
      }
    }
  }

  // ─────────────────────────────── maze
  mayRun(id: RatId, state: GameState): boolean {
    const { hub } = this;
    hub.state = state;
    if (this.changed(state)) this.sync(state);
    const a = hub.agents.get(id),
      map = this.map.read(state);
    return !(
      !a ||
      this.mazeRat ||
      map.far[map.start]! < 0 ||
      a.days < 28 ||
      a.body.mode === 'held' ||
      a.body.mode === 'ride' ||
      a.fear > 0.45 ||
      a.needs.sleep > 0.85 ||
      a.rat.health < 0.3 ||
      (a.rat.pregnancy && a.rt.morph.belly > 0.5)
    );
  }
  startMaze(id: RatId, state: GameState): boolean {
    if (!this.mayRun(id, state)) return false;
    const { hub, map } = this,
      a = hub.agents.get(id)!;
    this.taken(a);
    if (a.zone !== 'maze') {
      this.homeAt.set(id, [...a.rat.pos]);
      a.rat.where = 'maze';
    }
    // A changed board: old knowledge still helps, but is not trusted as before; a new goal starts from nothing.
    if (a.maze.key !== map.key) {
      const same = a.maze.key.split('|')[0] === map.key.split('|')[0];
      for (let i = 0; i < a.maze.q.length; i++) {
        a.maze.q[i] = same ? a.maze.q[i]! * 0.75 : 0;
        a.maze.n[i] = same ? a.maze.n[i]! * 0.4 : 0;
      }
      if (!same) {
        a.maze.runs = 0;
        a.maze.skill = 0;
      }
      a.maze.best = 0;
      a.maze.key = map.key;
    }
    centre(map.start, p);
    let d = 0;
    for (let k = 0; k < 4; k++)
      if (map.open[map.start * 4 + k]) {
        d = k;
        break;
      }
    a.body.fwd.set([1, 0, -1, 0][d]!, 0, [0, 1, 0, -1][d]!);
    // (A little before the middle of the cell: behind it the tail wants room between rump and wall.)
    a.place(p.addScaledVector(a.body.fwd, 0.035 * a.size), UP);
    a.body.surface = 'wood';
    hub.world.prize = true;
    this.mazeRat = id;
    a.wary = 0;
    a.begin(
      'maze',
      3,
      runMaze(a, map, this.soFar, (run, news) => this.finished(run, news, state)),
    );
    return true;
  }
  private finished(run: MazeRun, news: MazeNews, state: GameState): void {
    this.mazeRat = null;
    const runs = state.maze.runs;
    runs.push(run);
    if (runs.length > MAX_RUNS) runs.splice(0, runs.length - MAX_RUNS);
    this.hub.bus.emit('mazeDone', { ...run, ...news });
    this.hub.bus.emit('skill', { id: run.ratId, trick: 'maze', success: run.errors === 0 });
  }
  stopMaze(state: GameState): void {
    this.hub.state = state;
    for (const a of this.hub.list)
      if (a.zone === 'maze') {
        this.taken(a);
        a.rat.where = 'cage';
        const h = this.homeAt.get(a.id);
        if (h) a.body.pos.set(...h);
        if (this.hub.world.project(a.body.pos, 'cage', this.hub.hit)) a.place(this.hub.hit.pos, this.hub.hit.normal);
        a.set('idle');
        unstick(a);
        a.begin('setDown', 1, setDown(a));
      }
    this.hub.world.prize = false;
    this.mazeRat = null;
  }

  describe(id: RatId): string {
    const a = this.hub.agents.get(id);
    return a ? describe(a) : '';
  }
  lesson(id: RatId): Lesson | null {
    const a = this.hub.agents.get(id);
    return a ? lesson(a) : null;
  }
}
