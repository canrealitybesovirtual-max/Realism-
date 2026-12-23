/** Readings of one rat shared by the panel over the room and the profile on the laptop. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { NEEDS, TRICKS, type GameState, type NeedId, type Rat, type RatId } from '../core/types';
import { NOTICE } from '../sim/health';
import { liveTogether } from '../sim/housing';
import { EYES_DAY, WEANED_DAY } from '../sim/lifecycle';
import { useApp } from './ctx';
import { Icon } from './icons';
import { Meter, satisfied } from './parts';
import {
  ageDays,
  cap,
  grams,
  healthWord,
  illnessNow,
  listWords,
  needWord,
  NEED_LABEL,
  skillWord,
  their,
  them,
  they,
  TRICK_LABEL,
  trustWord,
} from './text';

export const WHERE_WORD: Record<Rat['where'], string> = {
  cage: 'In the cage',
  bed: 'On the bed',
  floor: 'On the floor',
  maze: 'In the maze',
  hand: 'In your hands',
  shoulder: 'On your shoulder',
  desk: 'On the desk',
};

/** An illness only counts as known once a watchful keeper could have noticed it, or the vet has. */
export const knownIllness = (r: Rat) => (r.illness && (r.illness.treated || r.illness.severity >= NOTICE) ? r.illness : null);

/** Blind and in the nest: nothing yet to say about play, friends or lessons. */
export const isNewborn = (r: Rat, now: number): boolean => ageDays(r, now) < EYES_DAY;

/** What a rat has learned to expect of a click. */
export interface ClickSense {
  level: number;
  word: string;
  /** a hint what to do next */ next: string;
}
export function clickSense(level: number): ClickSense {
  if (level < 0.12) return { level, word: 'Not yet', next: 'Click, then a treat at once. Ten times or so.' };
  if (level < 0.45) return { level, word: 'Starting to', next: 'A few more clicks, each with a treat.' };
  return { level, word: 'Sure of it', next: 'Time to try a cue.' };
}
/** How surely it expects a treat after a click, 0..1. */
export function useClick(rat: Rat): ClickSense {
  const lesson = useApp().minds().lesson?.(rat.id);
  return clickSense(lesson?.click ?? (rat.learn as { click?: number } | null)?.click ?? 0);
}

export interface Social {
  friends: { id: RatId; name: string }[];
  rivals: { id: RatId; name: string }[];
  rank: string;
}
function socialOf(s: GameState, r: Rat): Social {
  const met = Object.entries(r.bonds).filter(([id]) => s.rats[id]),
    company = Object.values(s.rats).some(o => o.id !== r.id && liveTogether(s, r, o));
  const pick = (f: (a: number) => boolean, dir: number) =>
    met
      .filter(([, b]) => f(b.affinity))
      .sort((a, b) => dir * (b[1].affinity - a[1].affinity))
      .map(([id]) => ({ id, name: s.rats[id]!.name }));
  const dom = met.length ? met.reduce((n, [, b]) => n + b.dominance, 0) / met.length : 0;
  const rank =
    !company
      ? 'Lives alone'
      : met.length === 0
        ? 'New to the group'
        : dom > 0.3
          ? 'Tends to lead the group'
          : dom < -0.3
            ? 'Gives way to the others'
            : 'In the middle of the group';
  return { friends: pick(a => a > 0.3, 1), rivals: pick(a => a < -0.25, -1), rank };
}

export function NeedsList({ rat, only = NEEDS }: { rat: Rat; only?: readonly NeedId[] }) {
  return (
    <ul class="needs">
      {only.map(id => (
        <li key={id}>
          <span class="nl">{NEED_LABEL[id]}</span>
          <span class="nw">{needWord(id, rat.needs[id])}</span>
          <Meter v={1 - rat.needs[id]} tone={satisfied(rat.needs[id])} label={NEED_LABEL[id]} />
        </li>
      ))}
    </ul>
  );
}

const MILK: readonly [number, string][] = [
  [0.3, 'A full belly of milk'],
  [0.6, 'Ready to drink'],
  [2, 'Hungry for milk'],
];
/** A pup in the nest: warm, fed, growing, and who looks after it. */
export function PupLines({ rat }: { rat: Rat }) {
  const s = useApp().getState(),
    days = ageDays(rat, s.time.bio),
    mum = rat.motherId ? s.rats[rat.motherId] : undefined,
    litter = Object.values(s.rats).filter(o => o.motherId === rat.motherId && o.born === rat.born).length,
    eyes = Math.max(1, Math.ceil(EYES_DAY - days)),
    first = rat.weights[0]?.g;
  return (
    <>
      <ul class="needs pup">
        <li>
          <span class="nl">Warmth</span>
          <span class="nw">{needWord('warmth', rat.needs.warmth)}</span>
          <Meter v={1 - rat.needs.warmth} tone={satisfied(rat.needs.warmth)} label="Warmth" />
        </li>
        <li>
          <span class="nl">Milk</span>
          <span class="nw">{MILK.find(([v]) => rat.needs.hunger < v)![1]}</span>
          <Meter v={1 - rat.needs.hunger} tone={satisfied(rat.needs.hunger)} label="Milk" />
        </li>
      </ul>
      <p class="pupweight">
        Weighs <b>{pupGrams(rat.weight, s.settings.units)}</b>
        {first && rat.weight * 1000 > first * 1.15 ? `, up from ${pupGrams(first / 1000, s.settings.units)} at birth` : ''}.
      </p>
      <p>
        {mum
          ? `${mum.name} keeps ${litter > 1 ? `all ${litter} of them` : them(rat.sex)} warm and fed in the nest.`
          : `Without a mother ${they(rat.sex)} is kept warm and fed by hand.`}{' '}
        {cap(their(rat.sex))} eyes open in {eyes === 1 ? 'a day' : `about ${eyes} days`}, and by {Math.round(WEANED_DAY / 7)} weeks{' '}
        {they(rat.sex)} eats on {their(rat.sex)} own.
      </p>
    </>
  );
}
const pupGrams = (kg: number, units: 'metric' | 'imperial'): string => (units === 'metric' ? `${(kg * 1000).toFixed(1)} g` : grams(kg, units));

export function TrustLine({ rat }: { rat: Rat }) {
  return (
    <div class="line">
      <span class="ll">{trustWord(rat.trust)}</span>
      <Meter v={rat.trust} tone="accent" label="Trust" />
    </div>
  );
}
export function HealthLine({ rat }: { rat: Rat }) {
  const ill = knownIllness(rat);
  return (
    <div class="line">
      <span class="ll">
        {healthWord(rat.health)}
        {ill && (
          <em class={ill.treated ? '' : 'warn'}>
            {illnessNow(ill)}
            {!ill.treated && ', needs a vet'}
          </em>
        )}
      </span>
      <Meter v={rat.health} tone={rat.health < 0.4 ? 'bad' : rat.health < 0.65 || (ill && !ill.treated) ? 'warn' : 'good'} label="Health" />
    </div>
  );
}
export function SocialLines({ rat }: { rat: Rat }) {
  const s = useApp().getState(),
    so = socialOf(s, rat);
  return (
    <div class="social">
      <p>{so.rank}.</p>
      {so.friends.length > 0 && <p>Close to {listWords(so.friends.slice(0, 4).map(f => f.name))}.</p>}
      {so.rivals.length > 0 && <p>Squabbles with {listWords(so.rivals.slice(0, 3).map(f => f.name))}.</p>}
      {so.friends.length === 0 && Object.keys(rat.bonds).some(id => s.rats[id]) && <p>No close friends yet.</p>}
    </div>
  );
}
export function SkillList({ rat }: { rat: Rat }) {
  const known = TRICKS.filter(t => rat.skills[t] && rat.skills[t]!.trials > 0),
    click = useClick(rat);
  return (
    <ul class="skills">
      <li>
        <span>Knows the click</span>
        <span class="nw">{click.word}</span>
        <Meter v={click.level} tone="accent" label="Knows the click" />
        {!known.length && <small>{click.next}</small>}
      </li>
      {known.map(t => {
        const k = rat.skills[t]!;
        return (
          <li key={t}>
            <span>{TRICK_LABEL[t]}</span>
            <span class="nw">{skillWord(k.level)}</span>
            <Meter v={k.level} tone="accent" label={TRICK_LABEL[t]} />
          </li>
        );
      })}
    </ul>
  );
}

/** The name, editable in place. */
export function NameEdit({ rat, big }: { rat: Rat; big?: boolean }) {
  const app = useApp(),
    [edit, setEdit] = useState(false),
    input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (edit) {
      input.current!.focus();
      input.current!.select();
    }
  }, [edit]);
  useEffect(() => setEdit(false), [rat.id]);
  const save = () => {
    // Leaving the field and pressing Enter both land here; the second finds it gone.
    const v = input.current?.value.trim();
    setEdit(false);
    if (v && v !== rat.name) app.run(app.commands.rename(rat.id, v));
  };
  if (edit) {
    return (
      <form
        class="nameedit"
        onSubmit={e => {
          e.preventDefault();
          save();
        }}
      >
        <input
          ref={input}
          class="field"
          maxLength={24}
          defaultValue={rat.name}
          aria-label={`New name for ${rat.name}`}
          onKeyDown={e => {
            e.stopPropagation();
            if (e.key === 'Escape') setEdit(false);
          }}
          onBlur={save}
        />
      </form>
    );
  }
  return (
    <div class={`name ${big ? 'big' : ''}`}>
      <h2>{rat.name}</h2>
      <button class="iconbtn" aria-label={`Rename ${rat.name}`} onClick={() => setEdit(true)}>
        <Icon name="edit" size={17} />
      </button>
    </div>
  );
}
