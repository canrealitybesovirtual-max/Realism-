import { HOUR } from '../core/types';
import type { Agent } from './agent';
import { clamp, ease, lerp, ramp, toward } from './util';

/**
 * How needs drift while a rat goes about its day (biological seconds). Eating, drinking, playing and company bring them down again
 * in the stories that do those things.
 *
 * Hunger and thirst climb quickly to "could eat" and slowly from there to desperate, so that a rat takes about ten meals and a dozen
 * drinks a day, yet an empty bowl takes two to three days and an empty bottle a day and a half to become an emergency.
 */
export const HUNGER_RISE = 3.3,
  THIRST_RISE = 4; // per day in the quick part of the curve, day and night averaged
/** Hunger and thirst grow more slowly in a body asleep. */
const RESTING = 0.65;
/** Seconds from "just been" to "badly wants to" at real time: company and toys bring them down in the stories. */
const PLAY = 2600,
  CURIOSITY = 1500,
  DIRT = 640,
  TEETH = 1500,
  ROMP = 640;
export function drift(a: Agent, dt: number, bio: number): void {
  const hub = a.hub,
    n = a.needs,
    h = (bio / HOUR) * (a.asleep ? RESTING : 1),
    busy = lerp(0.55, 1.45, hub.lively),
    awake = !a.asleep,
    days = a.days,
    tempo = hub.tempo;
  if (days >= 14) {
    n.hunger = clamp(n.hunger + h * ((HUNGER_RISE / 24) * busy * (1 - ramp(n.hunger, 0.38, 0.6)) + 0.0088));
    n.thirst = clamp(n.thirst + h * ((THIRST_RISE / 24) * busy * (1 - ramp(n.thirst, 0.38, 0.6)) + 0.014));
  } else {
    n.hunger = clamp(n.hunger + h * 0.22, 0, 0.75);
    n.thirst = clamp(n.thirst + h * 0.22, 0, 0.75);
  }

  // Sleep pressure: up when awake, down when asleep. The two rates set the share of time asleep. How long a round of waking and
  // sleeping lasts is told in seconds of yours, not of theirs: the body moves at its own pace however fast the days go, so a nap
  // is always some minutes and a waking spell long enough to live in.
  // Only where a day is over in a minute it keeps the hours of the light one sees go by: to bed as it gets day, out at dusk.
  const share = sleepShare(a),
    slower = 60 / hub.pace,
    round = lerp(290 * Math.pow(slower, 0.4), 620 * Math.pow(slower, 0.36), hub.lively),
    rate = (SWING * bio) / (round * hub.pace);
  // Friends keep the same hours: a rat tires sooner when the others lie down, and wakes sooner when they are up.
  let mates = 0,
    down = 0;
  for (const o of hub.list)
    if (o !== a && o.zone === a.zone && (a.rat.bonds[o.id]?.affinity ?? 0) > 0.2) {
      mates++;
      if (o.asleep) down++;
    }
  const pull = mates ? 0.3 * ((2 * down) / mates - 1) : 0;
  if (hub.dayInAMinute) n.sleep = ease(n.sleep, hub.lively < 0.62 + 0.14 * (a.rat.personality.bold - 0.5) ? 1 : 0, dt, 2);
  else n.sleep = clamp(n.sleep + (awake ? (rate * (1 + pull) * (1 - ramp(n.sleep, 0.7, 0.97))) / (1 - share) : (-rate * (1 - pull)) / share));

  const nest = a.packed || a.asleep ? 1 : 0,
    cover = a.cover;
  // Warm in a pile or a nest, cool alone in the open.
  n.warmth = ease(
    n.warmth,
    a.asleep ? (cover > 0.8 || a.packed ? 0.06 : 0.42) : lerp(0.4, 0.18, cover) - 0.12 * Math.min(1, a.body.speed * 4) - 0.15 * nest,
    bio,
    1500,
  );
  // Worry comes at once and goes slowly; a rat that is at home here is at ease in the open, too.
  const danger = clamp(0.26 - 0.16 * cover - 0.14 * a.trust + 0.85 * a.fear + 0.3 * a.wary - 0.14 * (a.rat.personality.bold - 0.5));
  n.safety = ease(n.safety, danger, dt, danger > n.safety ? 0.8 : 12);
  company(a, bio);
  if (awake) {
    const p = a.rat.personality,
      young = a.stage === 'juvenile' || a.stage === 'adolescent' ? 1.7 : a.stage === 'pup' ? 1.2 : a.stage === 'senior' ? 0.4 : 1,
      t = dt * tempo * (1 - 0.7 * a.low);
    n.play = clamp(n.play + (t / PLAY) * young * (0.6 + 0.8 * hub.lively));
    n.curiosity = clamp(n.curiosity + (t / CURIOSITY) * (0.45 + 1.1 * p.curious) * (0.5 + 0.7 * hub.lively));
    a.romp = clamp(a.romp + (t / ROMP) * hub.lively * playful(a));
    a.dirt = clamp(a.dirt + t / DIRT);
    a.gnaw = clamp(a.gnaw + t / TEETH);
  } else {
    a.dirt = clamp(a.dirt + (dt * tempo) / 2000);
    n.play = ease(n.play, 0.5, dt * tempo, 2500);
    n.curiosity = ease(n.curiosity, 0.5, dt * tempo, 1500);
  }
}

/** Play fighting is for the young: most of it in the weeks after weaning, less and less from ten weeks on, now and then in a grown rat, hardly ever in an old one. */
export const playful = (a: Agent): number => (a.stage === 'senior' ? 0.08 : lerp(1.6, 0.25, ramp(a.days, 48, 100)));

/** How far tiredness falls in one sleep. */
const SWING = 0.55;
/** Share of time this rat would spend asleep at this hour: well over three quarters of the day, a third of the busy hours. */
export function sleepShare(a: Agent): number {
  const m = a.rt.morph,
    s = lerp(0.68, 0.3, a.hub.lively * a.hub.lively),
    more = (m.stage === 'pup' ? 0.16 : m.stage === 'senior' ? 0.14 : m.stage === 'juvenile' ? 0.05 : 0) + 0.12 * a.low + 0.05 * m.belly;
  return clamp(s + more, 0.2, 0.9);
}

function company(a: Agent, bio: number): void {
  const n = a.needs;
  let friends = 0,
    near = 0;
  for (const o of a.hub.list) {
    if (o === a || o.zone !== a.zone || o.days < 14) continue;
    const bond = a.rat.bonds[o.id],
      like = bond ? bond.affinity : -0.2;
    if (like < 0.05) continue;
    friends++;
    const d = o.body.pos.distanceTo(a.body.pos);
    if (d < 0.28) near = Math.max(near, (1 - d / 0.28) * (0.5 + 0.5 * like));
  }
  // Alone for good it takes days to pine; your company helps a trusting rat, though not as much as its own kind.
  const you = a.trust > 0.5 && a.hub.player.known && a.heldFor > 0 ? 0.25 * a.trust : 0;
  if (near > 0) n.company = ease(n.company, 0.06, bio * near, 700);
  else if (friends) n.company = clamp(n.company + (bio / HOUR) * 0.32 * (0.6 + 0.8 * a.rat.personality.social) * (1 - ramp(n.company, 0.55, 0.8)));
  else n.company = ease(n.company, 0.96 - you, bio, (you ? 30 : 84) * HOUR);
}

/** What brings the blood down. */
const RESTFUL: ReadonlySet<string> = new Set(['rest', 'flop', 'groomFace', 'groomFlank', 'allogroom', 'groomed', 'brux', 'yawn']);
/** Feelings settle by themselves; worn-off pastimes become interesting again. */
export function settleMood(a: Agent, dt: number): void {
  const m = a.rt.mood,
    p = a.rat.personality,
    asleep = a.asleep;
  m.fear = Math.max(ease(m.fear, 0, dt, (a.cover > 0.7 ? 6 : 11) * (1.35 - 0.7 * p.calm)), a.wary * (a.cover > 0.7 ? 0.25 : 0.42));
  // Fed, in company, among people it knows: a rat like that is content most of the time.
  const you = a.metAt > a.hub.clock - 60 ? 0.1 : 0,
    want = Math.max(0, a.needs.hunger - 0.5) + Math.max(0, a.needs.thirst - 0.5) + 0.5 * Math.max(0, a.needs.company - 0.4),
    content = clamp(0.24 + (0.34 + you) * a.trust - 0.5 * a.low - 0.4 * want - m.fear);
  a.heat = ease(a.heat, 0, dt, asleep ? 20 : RESTFUL.has(a.act.id) ? 60 : 100);
  m.joy = ease(m.joy, content, dt, 16);
  m.arousal = ease(
    m.arousal,
    asleep ? 0.04 : clamp(0.2 + 0.3 * a.hub.lively + 0.3 * a.heat + 0.8 * m.fear + 0.4 * Math.min(1, a.body.speed * 2) - 0.25 * a.low),
    dt,
    asleep ? 5 : 2.5,
  );
  m.sleepiness = ease(m.sleepiness, asleep ? 1 : clamp(a.needs.sleep * 1.1 - 0.15), dt, asleep ? 3 : 1.5);
  const fade = (dt * a.hub.tempo) / 620;
  for (const k in a.lately) a.lately[k] = toward(a.lately[k]!, 0, fade);
  a.fresh = toward(a.fresh, 1, dt / 900 + (dt * (a.hub.pace - 1)) / 5400);
  a.bored = toward(a.bored, 0, (dt * a.hub.tempo) / 500);
}
/** A pastime loses its pull when it has just been done, and slowly gets it back. */
export const appeal = (a: Agent, goal: string): number => 1 - 0.75 * (a.lately[goal] ?? 0);
