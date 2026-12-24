/** What sits over the bedroom: time, news, what you can do, what is in your hand. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { SPEEDS, type Alert, type AlertKind, type PlayerMode, type Prompt, type RatId, type Settings, type ToolId } from '../core/types';
import { useApp } from './ctx';
import { ALERT_ICON, Icon } from './icons';
import { MazeCard } from './mazeCard';
import type { MazeTale } from './mazeTale';
import type { Place } from './nav';
import { DayCurve, Segmented } from './parts';
import { ago, clock, dayNumber, hourOf, hourWord, plural, SPEED_NOTE, SPEED_SHORT, SPEED_WORD } from './text';

export interface Notice {
  id: number;
  text: string;
  kind: AlertKind;
  ratId: RatId | null;
  /** seconds shown */ age: number;
}
export type Pop = '' | 'speed' | 'news' | 'menu' | 'tools';
export interface HudProps {
  notices: readonly Notice[];
  prompts: readonly Prompt[];
  tool: ToolId;
  /** fingers rather than a mouse: no key caps */ touch: boolean;
  /** a phone, or any window as small as one */ small: boolean;
  /** upright and narrow */ narrow: boolean;
  /** a phone on its side */ low: boolean;
  mode: PlayerMode;
  pop: Pop;
  maze: { running: RatId | null; since: number; at: number | null; tale: MazeTale };
  hint: string | null;
  setTool(t: ToolId): void;
  setPop(p: Pop): void;
  pickRun(k: number | null): void;
  /** To the laptop, straight at a page when one is given. */ visit(p: Place | null): void;
  closeHint(): void;
  dropNotice(id: number): void;
}

export const TOOLS: readonly { id: ToolId; text: string }[] = [
  { id: 'hand', text: 'Hand' },
  { id: 'treat', text: 'Treat' },
  { id: 'clicker', text: 'Clicker' },
  { id: 'broom', text: 'Broom' },
];

function News({ onDone }: { onDone(): void }) {
  const app = useApp(),
    s = app.getState();
  const list = s.alerts.slice(-14).reverse();
  const open = (a: Alert) => {
    onDone();
    if (a.ratId && s.rats[a.ratId]) app.openRat(a.ratId);
  };
  return (
    <div class="pop news" role="dialog" aria-label="News">
      {list.length === 0 && <p class="quiet">Nothing yet. All is calm.</p>}
      <ul class="scroll">
        {list.map(a => (
          <li key={a.id} class={a.read ? '' : 'new'}>
            <button onClick={() => open(a)}>
              <Icon name={ALERT_ICON[a.kind]} size={20} />
              <span>
                {a.text}
                <small>{ago(a.bio, s.time.bio)}</small>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Closes what is open on Escape or a press anywhere else. */
function useAway(open: boolean, close: () => void) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => {
      if (!box.current?.contains(e.target as Node)) close();
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      // Whoever steers by keys goes on from the button; after a mouse there is nothing to go on from.
      const at = document.activeElement as HTMLElement | null;
      if (at?.matches(':focus-visible')) box.current?.querySelector<HTMLElement>('[aria-expanded="true"]')?.focus();
      else at?.blur();
      close();
    };
    addEventListener('pointerdown', away, true);
    addEventListener('keydown', esc, true);
    return () => {
      removeEventListener('pointerdown', away, true);
      removeEventListener('keydown', esc, true);
    };
  }, [open]);
  return box;
}

/** Up and down walk through the buttons of a menu. */
function walkMenu(e: KeyboardEvent) {
  const step = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0;
  if (!step) return;
  const all = [...(e.currentTarget as HTMLElement).querySelectorAll('button')],
    at = all.indexOf(document.activeElement as HTMLButtonElement);
  all[(at + step + all.length) % all.length]?.focus();
  e.preventDefault();
  e.stopPropagation();
}

const PICTURE: readonly { v: Settings['quality']; text: string }[] = [
  { v: 'auto', text: 'Auto' },
  { v: 'low', text: 'Low' },
  { v: 'medium', text: 'Medium' },
  { v: 'high', text: 'High' },
];
/** Sound and picture without a walk to the laptop. */
function QuickMenu({ onAll }: { onAll(): void }) {
  const app = useApp(),
    s = app.getState().settings;
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => {
    s[k] = v;
    app.bus.emit('changed', { what: 'settings' });
    app.live.bump();
  };
  return (
    <div class="pop quick" role="dialog" aria-label="Sound and picture">
      <div class="qrow">
        <span>Sound</span>
        <button class="switch" role="switch" aria-checked={!s.muted} aria-label="Sound" onClick={() => set('muted', !s.muted)}>
          <i />
        </button>
      </div>
      <div class="slider">
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={s.volume}
          disabled={s.muted}
          aria-label="Volume"
          style={{ '--p': `${s.volume * 100}%` }}
          onInput={e => set('volume', +e.currentTarget.value)}
        />
      </div>
      <span class="qlabel">Picture</span>
      <Segmented
        label="Picture quality"
        value={s.quality === 'ultra' ? 'high' : s.quality}
        options={PICTURE}
        onChange={v => set('quality', v)}
      />
      <button class="btn small" onClick={onAll}>
        All settings, on the laptop
      </button>
    </div>
  );
}

function TimeBar({ short, open, setOpen, visit }: { short: boolean; open: Pop; setOpen(p: Pop): void; visit: HudProps['visit'] }) {
  const app = useApp(),
    s = app.getState(),
    bio = s.time.bio,
    speed = s.time.speed;
  const [resume, setResume] = useState(speed === 0 ? 10 : speed);
  const unread = s.alerts.reduce((n, a) => n + (a.read ? 0 : 1), 0);
  if (speed !== 0 && speed !== resume) setResume(speed);
  const close = () => {
    if (open === 'news') app.commands.readAlerts();
    setOpen('');
    app.live.bump();
  };
  const box = useAway(open !== '' && open !== 'tools', close);
  // When the minutes would only be a blur, the clock says as much as one can read.
  const week = speed === 10080,
    n = dayNumber(bio),
    when = week ? `Day ${n}` : speed === 1440 ? hourWord(bio) : clock(bio),
    day = week ? `Week ${Math.ceil(n / 7)}` : `Day ${n}`;
  const set = (v: (typeof SPEEDS)[number]) => {
    app.commands.setSpeed(v);
    setOpen('');
    app.live.bump();
  };
  return (
    <div class="timebar" ref={box}>
      <div class="bar">
        <div class="when">
          <DayCurve hour={hourOf(bio)} w={52} h={26} />
          <span>
            <b>{when}</b>
            <small>{day}</small>
          </span>
        </div>
        <button
          class="iconbtn halt"
          aria-label={speed === 0 ? 'Carry on' : 'Pause'}
          aria-keyshortcuts="P"
          onClick={() => set(speed === 0 ? resume : 0)}
        >
          <Icon name={speed === 0 ? 'play' : 'pause'} />
        </button>
        <button
          class="pace"
          aria-haspopup="menu"
          aria-expanded={open === 'speed'}
          aria-label={`Pace: ${SPEED_WORD[speed]}. Change`}
          onClick={() => (open === 'speed' ? close() : setOpen('speed'))}
        >
          {short ? (
            SPEED_SHORT[speed]
          ) : (
            <>
              <span class="whole">{SPEED_WORD[speed]}</span>
              <span class="brief">{SPEED_SHORT[speed]}</span>
            </>
          )}
          <Icon name="down" size={15} />
        </button>
        <button
          class="iconbtn bell"
          aria-label={unread ? `News, ${unread} unread` : 'News'}
          aria-expanded={open === 'news'}
          onClick={() => (open === 'news' ? close() : setOpen('news'))}
        >
          <Icon name="bell" />
          {unread > 0 && <i>{unread > 9 ? '9+' : unread}</i>}
        </button>
        <button
          class="iconbtn"
          aria-label={`Sound and picture${s.settings.muted ? ', sound is off' : ''}`}
          aria-expanded={open === 'menu'}
          onClick={() => (open === 'menu' ? close() : setOpen('menu'))}
        >
          <Icon name={s.settings.muted ? 'silent' : 'settings'} />
        </button>
        <button class="iconbtn" aria-label="To the laptop" title="To the laptop" onClick={() => visit(null)}>
          <Icon name="laptop" />
        </button>
      </div>
      {open === 'speed' && (
        <div class="pop paces" role="menu" aria-label="How fast time passes" onKeyDown={walkMenu}>
          {SPEEDS.map(v => (
            <button key={v} role="menuitemradio" aria-checked={v === speed} onClick={() => set(v)}>
              <span>
                {SPEED_WORD[v]}
                <small>{SPEED_NOTE[v]}</small>
              </span>
              {v === speed && <Icon name="check" size={18} />}
            </button>
          ))}
        </div>
      )}
      {open === 'news' && <News onDone={close} />}
      {open === 'menu' && (
        <QuickMenu
          onAll={() => {
            setOpen('');
            visit({ app: 'settings' });
          }}
        />
      )}
    </div>
  );
}

function Tools({ tool, setTool, touch, small, pop, setPop }: Pick<HudProps, 'tool' | 'setTool' | 'touch' | 'small' | 'pop' | 'setPop'>) {
  const open = pop === 'tools',
    setOpen = (on: boolean) => setPop(on ? 'tools' : ''),
    box = useAway(open, () => setOpen(false)),
    treats = useApp().getState().economy.stock.treat ?? 0;
  /** How many treats are left matters while they are in the hand, and when they run low. */
  const counted = tool === 'treat' || treats <= 5,
    low = treats <= 5 ? 'low' : '';
  const one = (t: (typeof TOOLS)[number], i: number) => (
    <button
      key={t.id}
      role="radio"
      aria-checked={t.id === tool}
      aria-label={t.id === 'treat' ? `Treat, ${plural(treats, 'piece')} left` : t.text}
      aria-keyshortcuts={String(i + 1)}
      onClick={() => {
        setTool(t.id);
        if (open) setOpen(false);
      }}
    >
      <Icon name={t.id} size={24} />
      {t.id === 'treat' && counted ? <span class={low}>{plural(treats, 'treat')}</span> : <span>{t.text}</span>}
      {!touch && <kbd>{i + 1}</kbd>}
    </button>
  );
  if (!small)
    return (
      <div class="tools" role="radiogroup" aria-label="In your hand">
        {TOOLS.map(one)}
      </div>
    );
  return (
    <div class="tools small" ref={box}>
      {open && (
        <div class="fan" role="radiogroup" aria-label="In your hand">
          {TOOLS.map(one)}
        </div>
      )}
      <button
        class="held"
        aria-expanded={open}
        aria-label={`In your hand: ${TOOLS.find(t => t.id === tool)!.text}. Change`}
        onClick={() => setOpen(!open)}
      >
        <Icon name={open ? 'close' : tool} size={26} />
        {tool === 'treat' && !open && <em class={low}>{treats}</em>}
      </button>
    </div>
  );
}

function Notices({ list, drop }: { list: readonly Notice[]; drop(id: number): void }) {
  const app = useApp();
  return (
    <div class="notices" role="status" aria-live="polite">
      {list.map(n => (
        <button
          key={n.id}
          class={`notice n-${n.kind}`}
          onClick={() => {
            drop(n.id);
            if (n.ratId && app.getState().rats[n.ratId]) app.openRat(n.ratId);
          }}
        >
          <Icon name={ALERT_ICON[n.kind]} size={20} />
          <span>{n.text}</span>
        </button>
      ))}
    </div>
  );
}

/** The way back is always the same, so it says nothing about the others. */
const BACK = 'X';
/** Quite other choices than before, not just one more or less among them. */
export const newChoices = (was: readonly Prompt[], now: readonly Prompt[]): boolean =>
  now.some(p => p.key !== BACK) && !now.some(p => p.key !== BACK && was.some(q => q.text === p.text));

/** The key that marks the moment. Under a thumb it is a round button of its own, always in the same place. */
const CLICK = 'Q';

export function Hud(p: HudProps) {
  const list = p.prompts.slice(0, 4),
    click = p.touch ? list.find(q => q.key === CLICK) : undefined,
    maze = p.mode === 'maze',
    card = maze && <MazeCard {...p.maze} onPick={p.pickRun} />;
  const prompts = (
    <div class={`prompts ${p.small ? 'small' : ''} ${p.mode === 'walk' ? 'walking' : ''}`}>
      {list.map(
        q =>
          q !== click && (
            <button key={q.key} onClick={q.act} tabIndex={p.touch ? 0 : -1}>
              {!p.touch && <kbd>{q.key}</kbd>}
              <span>{q.text}</span>
            </button>
          ),
      )}
    </div>
  );
  const below = (
    <div class="below">
      {p.hint && (
        <div class="hint" role="status">
          <p>{p.hint}</p>
          <button class="iconbtn" aria-label="Got it" onClick={p.closeHint}>
            <Icon name="close" size={18} />
          </button>
        </div>
      )}
      <Notices list={p.notices} drop={p.dropNotice} />
    </div>
  );
  /** Between the clock and the card there is no room for words: they stand on the floor beside the board. */
  const apart = maze && p.low;
  return (
    <div class={`hud in-${p.mode} ${p.narrow ? 'narrow' : ''} ${p.low ? 'low' : ''}`}>
      <div class="top-line">
        <TimeBar short={p.small || maze} open={p.pop} setOpen={p.setPop} visit={p.visit} />
        {!apart && below}
      </div>
      {apart && below}
      {maze && p.narrow ? (
        <div class="mazefoot">
          {card}
          {prompts}
        </div>
      ) : (
        <>
          {card}
          {prompts}
        </>
      )}
      {click && (
        <button class="clickbtn touch" aria-label="Click the clicker" onPointerDown={click.act}>
          <Icon name="clicker" size={30} />
          <span>Click</span>
        </button>
      )}
      {!maze && <Tools tool={p.tool} setTool={p.setTool} touch={p.touch} small={p.small} pop={p.pop} setPop={p.setPop} />}
    </div>
  );
}
