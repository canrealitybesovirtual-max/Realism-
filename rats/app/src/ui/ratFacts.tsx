/** Readings of one rat shared by the panel over the room and the profile on the laptop. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { NEEDS, TRICKS, type GameState, type Rat, type RatId } from '../core/types';
import { NOTICE } from '../sim/health';
import { useApp } from './ctx';
import { Icon } from './icons';
import { Meter, satisfied } from './parts';
import { healthWord, illnessNow, listWords, needWord, NEED_LABEL, skillWord, TRICK_LABEL, trustWord } from './text';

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

export interface Social {
  friends: { id: RatId; name: string }[];
  rivals: { id: RatId; name: string }[];
  rank: string;
}
function socialOf(s: GameState, r: Rat): Social {
  const met = Object.entries(r.bonds).filter(([id]) => s.rats[id]);
  const pick = (f: (a: number) => boolean, dir: number) =>
    met
      .filter(([, b]) => f(b.affinity))
      .sort((a, b) => dir * (b[1].affinity - a[1].affinity))
      .map(([id]) => ({ id, name: s.rats[id]!.name }));
  const dom = met.length ? met.reduce((n, [, b]) => n + b.dominance, 0) / met.length : 0;
  const rank =
    met.length === 0
      ? 'Lives alone'
      : dom > 0.3
        ? 'Tends to lead the group'
        : dom < -0.3
          ? 'Gives way to the others'
          : 'In the middle of the group';
  return { friends: pick(a => a > 0.3, 1), rivals: pick(a => a < -0.25, -1), rank };
}

export function NeedsList({ rat }: { rat: Rat }) {
  return (
    <ul class="needs">
      {NEEDS.map(id => (
        <li key={id}>
          <span class="nl">{NEED_LABEL[id]}</span>
          <span class="nw">{needWord(id, rat.needs[id])}</span>
          <Meter v={1 - rat.needs[id]} tone={satisfied(rat.needs[id])} label={NEED_LABEL[id]} />
        </li>
      ))}
    </ul>
  );
}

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
  const known = TRICKS.filter(t => rat.skills[t] && rat.skills[t]!.trials > 0);
  if (!known.length) return <p class="quiet">Nothing taught yet. Take the clicker and some treats, and wait for a moment worth marking.</p>;
  return (
    <ul class="skills">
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
