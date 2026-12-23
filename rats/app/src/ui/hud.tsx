/** What sits over the bedroom: time, news, what you can do, what is in your hand. */
import { useEffect, useRef, useState } from 'preact/hooks';
import { SPEEDS, type Alert, type AlertKind, type Prompt, type RatId, type ToolId } from '../core/types';
import { useApp } from './ctx';
import { ALERT_ICON, Icon } from './icons';
import { DayCurve } from './parts';
import { ago, clock, dayNumber, hourOf, hourWord, plural, SPEED_NOTE, SPEED_SHORT, SPEED_WORD } from './text';

export interface Notice {
  id: number;
  text: string;
  kind: AlertKind;
  ratId: RatId | null;
  /** seconds shown */ age: number;
}
export interface HudProps {
  notices: readonly Notice[];
  prompts: readonly Prompt[];
  tool: ToolId;
  /** fingers rather than a mouse: no key caps */ touch: boolean;
  /** a phone, or any window as small as one */ small: boolean;
  /** upright and narrow */ narrow: boolean;
  /** on foot: the walking thumb has its corner */ walking: boolean;
  hint: string | null;
  setTool(t: ToolId): void;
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
      close();
      box.current?.querySelector<HTMLElement>('[aria-expanded]')?.focus();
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

function TimeBar({ narrow }: { narrow: boolean }) {
  const app = useApp(),
    s = app.getState(),
    bio = s.time.bio,
    speed = s.time.speed;
  const [open, setOpen] = useState<'' | 'speed' | 'news'>('');
  const [resume, setResume] = useState(speed === 0 ? 10 : speed);
  const unread = s.alerts.reduce((n, a) => n + (a.read ? 0 : 1), 0);
  if (speed !== 0 && speed !== resume) setResume(speed);
  const close = () => {
    if (open === 'news') app.commands.readAlerts();
    setOpen('');
    app.live.bump();
  };
  const box = useAway(open !== '', close);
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
          class="iconbtn"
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
          {(narrow ? SPEED_SHORT : SPEED_WORD)[speed]}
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
    </div>
  );
}

function Tools({ tool, setTool, touch, small }: Pick<HudProps, 'tool' | 'setTool' | 'touch' | 'small'>) {
  const [open, setOpen] = useState(false),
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
        setOpen(false);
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

export function Notices({ list, drop }: { list: readonly Notice[]; drop(id: number): void }) {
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

export function Hud(p: HudProps) {
  return (
    <div class="hud">
      <TimeBar narrow={p.narrow} />
      <div class="below">
        {p.hint && (
          <div class="hint" role="note">
            <p>{p.hint}</p>
            <button class="iconbtn" aria-label="Got it" onClick={p.closeHint}>
              <Icon name="close" size={18} />
            </button>
          </div>
        )}
        <Notices list={p.notices} drop={p.dropNotice} />
      </div>
      <div class={`prompts ${p.small ? 'small' : ''} ${p.walking ? 'walking' : ''}`}>
        {p.prompts.slice(0, 4).map(q => (
          <button key={q.key} onClick={q.act} tabIndex={p.touch ? 0 : -1}>
            {!p.touch && <kbd>{q.key}</kbd>}
            <span>{q.text}</span>
          </button>
        ))}
      </div>
      <Tools tool={p.tool} setTool={p.setTool} touch={p.touch} small={p.small} />
    </div>
  );
}
