/**
 * The selected rat. A card at the side of the room; on phones one slim strip that opens into the card, so that reading about a rat
 * never hides it.
 */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { Player, Rat, RatId, TrickId } from '../core/types';
import { useApp } from './ctx';
import { Icon } from './icons';
import { Meter, Portrait } from './parts';
import { HealthLine, NameEdit, NeedsList, SkillList, SocialLines, TrustLine, WHERE_WORD } from './ratFacts';
import { ageOf, sexWord, TRICK_SHORT } from './text';

const CUES: readonly TrickId[] = ['come', 'spin', 'stand', 'fetch', 'jump', 'lever'];
/** How far a finger must travel to count as a swipe. */
const SWIPE = 24;

/** `side` stands beside the room, `sheet` rises from below on an upright phone. */
export type CardForm = 'side' | 'sheet';
/** What the open card means for everything else: a strip leaves the room free, the others take their part of it. */
export type CardState = 'none' | 'strip' | CardForm;

interface Props {
  id: RatId;
  form: CardForm;
  /** a phone: begins as a strip */ small: boolean;
  onClose(): void;
  onVet(): void;
  onPage(): void;
  onDock(px: number, state: CardState): void;
}

function Cues({ rat, player }: { rat: Rat; player: Player }) {
  return (
    <div class="cues" role="group" aria-label="Give a cue">
      {CUES.map(t => (
        <button key={t} onClick={() => player.cue(t)}>
          <span>{TRICK_SHORT[t]}</span>
          <Meter v={rat.skills[t]?.level ?? 0} tone="accent" label={`How sure of ${TRICK_SHORT[t]}`} />
        </button>
      ))}
    </div>
  );
}

export function RatPanel({ id, form, small, onClose, onVet, onPage, onDock }: Props) {
  const app = useApp(),
    s = app.getState(),
    rat = s.rats[id];
  const [open, setOpen] = useState(false),
    box = useRef<HTMLElement>(null),
    from = useRef<number | null>(null),
    swiped = useRef(false);
  const full = !small || open;
  useEffect(() => setOpen(false), [id]);
  useLayoutEffect(() => {
    onDock(form === 'sheet' && box.current ? box.current.offsetHeight : 0, full ? form : 'strip');
  });
  useEffect(() => () => onDock(0, 'none'), []);
  if (!rat) return null;
  const player = app.player(),
    now = s.time.bio,
    training = player.tool === 'clicker' || player.tool === 'treat';

  const down = (e: PointerEvent) => {
    from.current = e.clientY;
    swiped.current = false;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const up = (e: PointerEvent) => {
    const dy = from.current === null ? 0 : e.clientY - from.current;
    from.current = null;
    swiped.current = Math.abs(dy) > SWIPE;
    if (!swiped.current) return;
    // From below the card is pulled up, from the top it is pulled down. The other way puts it away.
    if (form === 'sheet' ? dy < 0 : dy > 0) setOpen(true);
    else if (open) setOpen(false);
    else onClose();
  };
  /** A swipe ends in a click as well; only a plain press turns the card over. */
  const turn = () => {
    if (!swiped.current) setOpen(!open);
    swiped.current = false;
  };
  const handle = { 'aria-expanded': open, onPointerDown: down, onPointerUp: up, onClick: turn };
  const shut = (
    <button class="iconbtn x" aria-label="Close" onClick={onClose}>
      <Icon name="close" />
    </button>
  );

  if (!full)
    return (
      <aside ref={box} class={`ratstrip ${form} ${form === 'sheet' ? 'ratpanel' : ''}`} aria-label={rat.name}>
        <div class="top">
          <button class="peek" aria-label={`More about ${rat.name}`} {...handle}>
            <Portrait of={id} size={48} />
            <span>
              <b>{rat.name}</b>
              <small>{app.minds().describe(id)}</small>
            </span>
            <Icon name={form === 'sheet' ? 'up' : 'down'} size={18} />
          </button>
          {shut}
        </div>
        {training && <Cues rat={rat} player={player} />}
      </aside>
    );
  return (
    <aside ref={box} class={`ratpanel ${form} full`} aria-label={rat.name}>
      {small && form === 'sheet' && (
        <button class="grip" aria-label="Show less" {...handle}>
          <i />
        </button>
      )}
      <header>
        <Portrait of={id} size={small ? 60 : 76} px={76} />
        <div>
          <NameEdit rat={rat} />
          <p>
            {sexWord(rat.sex)}, {ageOf(rat, now)}
          </p>
          <p>{rat.coat.name}</p>
        </div>
        {small && form === 'side' ? (
          <button class="iconbtn x" aria-label="Show less" aria-expanded onClick={() => setOpen(false)}>
            <Icon name="up" />
          </button>
        ) : (
          shut
        )}
      </header>
      <p class="says">{app.minds().describe(id)}</p>
      {training && <Cues rat={rat} player={player} />}
      <div class="scroll body">
        <NeedsList rat={rat} />
        <section>
          <TrustLine rat={rat} />
          <HealthLine rat={rat} />
        </section>
        <section>
          <SocialLines rat={rat} />
        </section>
        <section>
          <SkillList rat={rat} />
        </section>
        <footer>
          <span>{WHERE_WORD[rat.where]}</span>
          <button class="btn small" onClick={onPage}>
            <Icon name="rats" size={18} />
            {rat.sex === 'f' ? 'Her' : 'His'} page
          </button>
          <button class="btn small" onClick={onVet}>
            <Icon name="vet" size={18} />
            Vet
          </button>
        </footer>
      </div>
    </aside>
  );
}
