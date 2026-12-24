/**
 * The selected rat. A card at the side of the room; on phones one slim strip that opens into the card, so that reading about a rat
 * never hides it.
 */
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Player, PlayerMode, Rat, RatId, TrickId } from '../core/types';
import { useApp } from './ctx';
import { Icon } from './icons';
import { Meter, Portrait } from './parts';
import { HealthLine, isNewborn, NameEdit, NeedsList, PupLines, SkillList, SocialLines, TrustLine, useClick, WHERE_WORD } from './ratFacts';
import { ageOf, pct, plural, sexWord, TRICK_SHORT } from './text';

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
  mode: PlayerMode;
  /** the whole card, on a phone */ open: boolean;
  onOpen(open: boolean): void;
  onClose(): void;
  onVet(): void;
  onPage(): void;
  onDock(px: number, state: CardState): void;
}

/** Metres over which a word and an open hand still reach a rat on the loose. */
const REACH = 1.6;
/**
 * Whether one can train this rat from here. Leaning in the whole cage is within reach, whichever end of it the rat is at; standing before it
 * there is a wall of wire between the hand and the rat.
 */
export const within = (rat: Rat, mode: PlayerMode, at: { x: number; z: number } | undefined, you: readonly number[]): boolean =>
  rat.where === 'cage' ? mode === 'lean' : !!at && mode !== 'maze' && Math.hypot(at.x - you[0]!, at.z - you[2]!) < REACH;

/** The line under the name. In a lesson the answer to the cue already stands with the cues, and on the strip there is no room for both, so only what follows it is said here. */
function sayOf(line: string, did: string | null | undefined) {
  const rest = did && line.startsWith(did) ? line.slice(did.length + 1).trim() : '';
  return rest || line;
}

/** So little of a lesson still goes in when the head or the belly is full. */
const TIRED = 0.4;
/** What it did about the last cue, whether that was worth a click, and whether the click and the treat came in time. */
function LessonLine({ rat }: { rat: Rat }) {
  const app = useApp(),
    l = app.minds().lesson?.(rat.id),
    click = useClick(rat),
    tries = l?.last ? app.tries.of(rat.id, l.last.trick) : [],
    last = tries[tries.length - 1];
  if (!l?.did) return <>{l?.timing ? `${l.timing}.` : `Knows the click: ${click.word.toLowerCase()}. ${click.next}`}</>;
  const then =
    (l.keen ?? 1) < TIRED
      ? 'Time for a break: a little and often teaches most.'
      : l.timing
        ? `${l.timing}.`
        : !last?.reach
          ? ''
          : last.worth
            ? 'Worth a click.'
            : 'It has gone farther before: let this one pass.';
  return (
    <>
      <b>{l.did}.</b> {then}
    </>
  );
}
/** How far each of the last tries went, the newest at the right. */
function TryBars({ rat, trick }: { rat: Rat; trick: TrickId }) {
  const tries = useApp().tries.of(rat.id, trick);
  if (!tries.length) return null;
  const last = tries[tries.length - 1]!;
  return (
    <span
      class="tries"
      role="img"
      aria-label={`Last ${plural(tries.length, 'try', 'tries')} of ${TRICK_SHORT[trick]}. The latest went ${pct(last.reach)} of the way.`}
    >
      {tries.map((t, i) => (
        <i key={i} class={t.worth ? 'worth' : ''} style={{ height: `${Math.max(9, t.reach * 100)}%` }} />
      ))}
    </span>
  );
}
function Cues({ rat, player }: { rat: Rat; player: Player }) {
  return (
    <div class="cues" role="group" aria-label="Give a cue">
      {CUES.map(t => (
        <button key={t} class={player.trick === t ? 'on' : ''} aria-pressed={player.trick === t} onClick={() => player.cue(t)}>
          <span>{TRICK_SHORT[t]}</span>
          <Meter v={rat.skills[t]?.level ?? 0} tone="accent" label={`How sure of ${TRICK_SHORT[t]}`} />
        </button>
      ))}
    </div>
  );
}

export function RatPanel({ id, form, small, mode, open, onOpen, onClose, onVet, onPage, onDock }: Props) {
  const app = useApp(),
    s = app.getState(),
    rat = s.rats[id];
  const box = useRef<HTMLElement>(null),
    from = useRef<number | null>(null),
    swiped = useRef(false);
  const full = !small || open;
  useLayoutEffect(() => {
    onDock(form === 'sheet' && box.current ? box.current.offsetHeight : 0, full ? form : 'strip');
  });
  useEffect(() => () => onDock(0, 'none'), []);
  if (!rat) return null;
  const player = app.player(),
    now = s.time.bio,
    newborn = isNewborn(rat, now),
    training =
      within(rat, mode, app.minds().runtimes.get(id)?.body.pos, s.player.pos) && !newborn && (player.tool === 'clicker' || player.tool === 'treat'),
    says = sayOf(app.minds().describe(id), training || !full ? app.minds().lesson?.(id)?.last?.did : null);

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
    if (form === 'sheet' ? dy < 0 : dy > 0) onOpen(true);
    else if (open) onOpen(false);
    else onClose();
  };
  /** A swipe ends in a click as well; only a plain press turns the card over. */
  const turn = () => {
    if (!swiped.current) onOpen(!open);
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
      <aside
        ref={box}
        class={`ratstrip ${form} ${form === 'sheet' ? 'ratpanel' : ''} ${training ? 'teaches' : mode === 'walk' || mode === 'maze' ? 'slim' : ''}`}
        aria-label={rat.name}
      >
        <div class="top">
          <button class="peek" aria-label={`More about ${rat.name}`} {...handle}>
            <Portrait of={id} size={48} />
            <span>
              <b>
                {rat.name}
                {training && <TryBars rat={rat} trick={player.trick} />}
              </b>
              <small>{training ? <LessonLine rat={rat} /> : says}</small>
            </span>
            {!training && <Icon name={form === 'sheet' ? 'up' : 'down'} size={18} />}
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
          <button class="iconbtn x" aria-label="Show less" aria-expanded onClick={() => onOpen(false)}>
            <Icon name="up" />
          </button>
        ) : (
          shut
        )}
      </header>
      <p class="says">{says}</p>
      {training && (
        <div class="lesson">
          <p role="status">
            <span>
              <LessonLine rat={rat} />
            </span>
            <TryBars rat={rat} trick={player.trick} />
          </p>
          <Cues rat={rat} player={player} />
        </div>
      )}
      <div class="scroll body">
        {newborn ? (
          <>
            <PupLines rat={rat} />
            <section>
              <HealthLine rat={rat} />
            </section>
          </>
        ) : (
          <>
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
          </>
        )}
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
