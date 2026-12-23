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
export function drift(a: Agent, dt: number, bio: number): void {
  const hub = a.hub,
    n = a.needs,
    h = bio / HOUR,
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

  // Sleep pressure: up when awake, down when asleep. The two rates set the share of time asleep, and the clock sets the rates.
  const share = sleepShare(a),
    cycle = lerp(130 * Math.pow(hub.pace, 0.7), 700 * Math.pow(hub.pace, 0.33), hub.lively) / 0.42;
  // Friends keep the same hours: a rat tires sooner when the others lie down, and wakes sooner when they are up.
  let mates = 0,
    down = 0;
  for (const o of hub.list)
    if (o !== a && o.zone === a.zone && (a.rat.bonds[o.id]?.affinity ?? 0) > 0.2) {
      mates++;
      if (o.asleep) down++;
    }
  const pull = mates ? 0.35 * ((2 * down) / mates - 1) : 0;
  n.sleep = clamp(
    n.sleep +
      (awake ? share * (1 + pull) * (1 - 0.6 * ramp(n.sleep, 0.7, 0.95)) : (share - 1) * (1 - pull)) *
        (bio / cycle) *
        (awake && a.hold === 2 ? 0.6 : 1),
  );

  const nest = a.packed || a.asleep ? 1 : 0,
    cover = a.cover;
  // Warm in a pile or a nest, cool alone in the open.
  n.warmth = ease(
    n.warmth,
    a.asleep ? (cover > 0.8 || a.packed ? 0.06 : 0.42) : lerp(0.4, 0.18, cover) - 0.12 * Math.min(1, a.body.speed * 4) - 0.15 * nest,
    bio,
    1500,
  );
  n.safety = ease(
    n.safety,
    clamp(0.34 - 0.24 * cover + 0.75 * a.fear + 0.4 * a.wary - 0.18 * (a.rat.personality.bold - 0.5)),
    dt * tempo,
    14,
  );
  company(a, bio);
  if (awake) {
    const p = a.rat.personality,
      young = a.stage === 'juvenile' || a.stage === 'adolescent' ? 1.7 : a.stage === 'pup' ? 1.2 : a.stage === 'senior' ? 0.4 : 1,
      t = dt * tempo * (1 - 0.7 * a.low);
    n.play = clamp(n.play + (t / 700) * young * (0.6 + 0.8 * hub.lively));
    n.curiosity = clamp(n.curiosity + (t / 480) * (0.45 + 1.1 * p.curious) * (0.5 + 0.7 * hub.lively));
    a.dirt = clamp(a.dirt + t / 290);
    a.gnaw = clamp(a.gnaw + t / 700);
  } else {
    a.dirt = clamp(a.dirt + (dt * tempo) / 900);
    n.play = clamp(n.play + (dt * tempo) / 2500);
    n.curiosity = ease(n.curiosity, 0.45, dt * tempo, 500);
  }
}

/** Share of time this rat would spend asleep at this hour: near three quarters in the day, a third in the busy hours. */
export function sleepShare(a: Agent): number {
  const m = a.rt.morph,
    s = lerp(0.86, 0.4, a.hub.lively),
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
  else if (friends)
    n.company = clamp(n.company + (bio / HOUR) * 0.32 * (0.6 + 0.8 * a.rat.personality.social) * (1 - ramp(n.company, 0.55, 0.8)));
  else n.company = ease(n.company, 0.96 - you, bio, (you ? 30 : 84) * HOUR);
}

/** Feelings settle by themselves; worn-off pastimes become interesting again. */
export function settleMood(a: Agent, dt: number): void {
  const m = a.rt.mood,
    p = a.rat.personality,
    asleep = a.asleep;
  m.fear = Math.max(ease(m.fear, 0, dt, (a.cover > 0.7 ? 6 : 11) * (1.35 - 0.7 * p.calm)), a.wary * (a.cover > 0.7 ? 0.35 : 0.62));
  const content = clamp(
    0.28 + 0.25 * a.trust * (a.metAt > a.hub.clock - 60 ? 1 : 0) - 0.5 * a.low - 0.4 * Math.max(0, a.needs.hunger - 0.5) - m.fear,
  );
  m.joy = ease(m.joy, content, dt, 16);
  m.arousal = ease(
    m.arousal,
    asleep ? 0.04 : clamp(0.22 + 0.35 * a.hub.lively + 0.8 * m.fear + 0.4 * Math.min(1, a.body.speed * 2) - 0.25 * a.low),
    dt,
    asleep ? 5 : 2.5,
  );
  m.sleepiness = ease(m.sleepiness, asleep ? 1 : clamp(a.needs.sleep * 1.1 - 0.15), dt, asleep ? 3 : 1.5);
  const fade = (dt * a.hub.tempo) / 260;
  for (const k in a.lately) a.lately[k] = toward(a.lately[k]!, 0, fade);
  a.fresh = toward(a.fresh, 1, dt / 900 + (dt * (a.hub.pace - 1)) / 5400);
  a.bored = toward(a.bored, 0, (dt * a.hub.tempo) / 500);
}
/** A pastime loses its pull when it has just been done, and slowly gets it back. */
export const appeal = (a: Agent, goal: string): number => 1 - 0.75 * (a.lately[goal] ?? 0);
