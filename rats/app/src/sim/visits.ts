/**
 * Ruth from the rescue looks in every few weeks. Good keeping pays: she brings a little support money and a bag of treats. Where things have
 * been let go she does what cannot wait herself, and leaves the bills.
 */
import { DAY, HOUR, type Bus, type GameState, type Rng } from '../core/types';
import { say, turn } from './alerts';
import { BEDDING_STOCK, catalogEntry, VET_TREAT } from './catalog';
import { addReputation, pay } from './economy';
import type { Table } from './feeding';
import { words } from './health';
import { crowding, type Fittings } from './housing';
import { ageDays, clamp, ramp, WEANED_DAY } from './lifecycle';
import type { Mode } from './mode';

export const VISIT_EVERY = 21 * DAY;
/** Support for a home that is kept well, and for one that is kept fairly. */
export const SUPPORT = 20,
  SOME_SUPPORT = 9;
export const WELL = 0.8,
  FAIR = 0.55;
const TREATS = 15;
/** A day weighs this much in the average she goes by. */
const DAILY = 0.12;

/** One day of keeping, 0..1. */
export function keeping(s: GameState, f: Fittings, at: readonly Table[]): number {
  const now = s.time.bio;
  const clean = ramp(s.housing.beddingClean, 0.02, 0.3);
  const fed = at.every(t => t.bowls > 1 && t.bottles > 1) ? 1 : 0;
  let ill = 0;
  let lonely = 0;
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (r.illness && !r.illness.treated && r.illness.severity > 0.3 && now - r.illness.since > 10 * DAY) ill = 1;
    if (r.needs.company > 0.85 && ageDays(r, now) > WEANED_DAY) lonely = 1;
  }
  const full = ramp(crowding(s), 1, 1.8);
  return clamp(1 - 0.5 * (1 - clean) - 0.6 * (1 - fed) - 0.35 * ill - 0.15 * lonely - 0.25 * full - (f.chew ? 0 : 0.08));
}

/** Called on the hour while there are rats in the house. */
export function visits(s: GameState, f: Fittings, at: readonly Table[], clock: number, rng: Rng, bus: Bus, mode: Mode): void {
  const v = s.economy.visits;
  if (clock === 9 && !mode.safe) v.kept += (keeping(s, f, at) - v.kept) * DAILY;
  // She comes toward evening, when somebody is up, and never to a locked door.
  if (mode.safe || s.time.bio < v.nextBio || clock < 16 || clock > 19) return;
  // She goes by the last weeks, and by what she finds when the door opens.
  const poor = v.kept < FAIR || s.housing.beddingClean < 0.05 || forgotten(s),
    well = !poor && v.kept >= WELL;
  // Whoever sits before the cage would see her come in: where all is well she rings then, and otherwise she comes when you have been out.
  if (mode.live && !well) return;
  v.nextBio = (Math.floor(s.time.bio / DAY) * 24 + 17) * HOUR + VISIT_EVERY;
  const n = (s.marks['visits'] = (s.marks['visits'] ?? 0) + 1);
  if (poor) letGo(s, bus);
  else {
    const sum = well ? SUPPORT : SOME_SUPPORT;
    pay(s, bus, 'allowance', 'Support from the rescue', sum);
    if (well) s.economy.stock['treat'] = (s.economy.stock['treat'] ?? 0) + TREATS;
    addReputation(s, well ? 0.02 : 0);
    const rat = rng.pick(at.flatMap(t => t.rats));
    const told = mode.live
      ? 'Ruth from the rescue rang to hear how everyone is. “I tell people about this cage,” she said.'
      : well
        ? praise(n, rat?.name ?? 'Everyone')
        : advice(s, f);
    say(bus, 'money', `${told} She ${mode.live ? 'has sent' : 'left'} $${sum} toward their keep${well ? ' and a bag of sunflower hearts' : ''}.`);
  }
}

/** Somebody has been plainly ill for a month and never seen a vet. */
function forgotten(s: GameState): boolean {
  for (const id in s.rats) {
    const i = s.rats[id]!.illness;
    if (i && !i.treated && i.severity > 0.5 && s.time.bio - i.since > 28 * DAY) return true;
  }
  return false;
}

function praise(n: number, name: string): string {
  return turn(n, [
    `Ruth from the rescue looked in to see how everyone has settled, and stayed for tea. ${name} came to the bars to look at her.`,
    `Ruth from the rescue came by. “Bright eyes, clean cage. I wish they were all like this.”`,
    `Ruth from the rescue sat with the rats for half an hour. ${name} went through her sleeve and out at the collar.`,
    `Ruth from the rescue looked in on her way home. “I tell people about this cage,” she said.`,
    `Ruth from the rescue came with a handful of willow twigs, and ${name} carried off the longest.`,
    `Ruth from the rescue had only a minute, and stayed for an hour. ${name} fell asleep on her scarf.`,
  ]);
}

/** The one thing that would help most. */
function advice(s: GameState, f: Fittings): string {
  const came = 'Ruth from the rescue looked in.';
  if (s.housing.beddingClean < 0.25) return `${came} The rats look well, but the bedding should have been changed days ago, and she said so kindly.`;
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (r.illness && !r.illness.treated) return `${came} She held ${r.name} for a while and thinks the vet should see ${words(r).them} this week.`;
    if (r.needs.company > 0.85) return `${came} She watched ${r.name} sit alone, and asked whether there might be room for a friend.`;
  }
  if (crowding(s) > 1) return `${came} She counted noses twice. It is a full house, and some of them would do well in a home of their own.`;
  if (!f.chew) return `${came} She missed something to gnaw in the cage. Teeth never stop growing.`;
  return `${came} It is better than it was a while ago, she said. Little and often is the whole secret.`;
}

/** What cannot wait she does herself: fresh bedding, and the vet for whoever has been ill too long. The bills are yours. */
function letGo(s: GameState, bus: Bus): void {
  const { housing: h, economy: e } = s;
  const did: string[] = [];
  const bill = (kind: 'supplies' | 'vet', label: string, price: number): void => {
    const sum = Math.min(price, Math.max(0, Math.floor(e.money)));
    if (sum) pay(s, bus, kind, label, -sum);
  };
  if (h.beddingClean < 0.4 && h.bedding !== 'none') {
    const key = BEDDING_STOCK[h.bedding];
    if ((e.stock[key] ?? 0) >= 1) e.stock[key] = e.stock[key]! - 1;
    else bill('supplies', 'Bedding, brought by the rescue', Math.ceil(catalogEntry(`bedding-${h.bedding}`)!.price / 2));
    h.beddingClean = 1;
    did.push('changed the bedding');
    bus.emit('changed', { what: 'housing' });
  }
  for (const id in s.rats) {
    const r = s.rats[id]!;
    if (!r.illness || r.illness.treated || r.illness.severity < 0.25) continue;
    r.illness.treated = true;
    bill('vet', `Vet for ${r.name}, taken by the rescue`, VET_TREAT[r.illness.kind]);
    did.push(`took ${r.name} to the vet`);
  }
  addReputation(s, -0.06);
  const n = (s.marks['scolded'] = (s.marks['scolded'] ?? 0) + 1);
  if (!did.length) {
    say(bus, 'care', 'Ruth from the rescue looked in and was quiet for a while. These rats have gone short lately. She will come again.');
    return;
  }
  const work = did.length > 1 ? `${did.slice(0, -1).join(', ')} and ${did[did.length - 1]}` : did[0]!;
  say(
    bus,
    'care',
    turn(n, [
      `Ruth from the rescue looked in and did not like what she saw. She ${work}, and left you the bills. “They cannot do it themselves,” she said.`,
      `Ruth from the rescue came again. She ${work} without a word, and the bills lie on the desk.`,
      `Ruth from the rescue ${work}. “I would so like to come here just for tea,” she said, and left the bills.`,
    ]),
  );
}
