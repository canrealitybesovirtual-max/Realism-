/** What sits over the bedroom: time, news, what you can do, what is in your hand. */
import { useState } from 'preact/hooks';
import { SPEEDS, type Alert, type AlertKind, type Prompt, type RatId, type ToolId } from '../core/types';
import { useApp } from './ctx';
import { ALERT_ICON, Icon } from './icons';
import { DayCurve } from './parts';
import { ago, clock, dayNumber, hourOf, SPEED_WORD } from './text';

export interface Notice { id: number; text: string; kind: AlertKind; ratId: RatId | null }
export interface HudProps {
  notices: readonly Notice[]; prompts: readonly Prompt[]; tool: ToolId; touch: boolean; hint: string | null; /** a rat panel is docked on the right */ panel: boolean;
  setTool(t: ToolId): void; closeHint(): void; dropNotice(id: number): void;
}

export const TOOLS: readonly { id: ToolId; text: string }[] = [{ id: 'hand', text: 'Hand' }, { id: 'treat', text: 'Treat' }, { id: 'clicker', text: 'Clicker' }, { id: 'broom', text: 'Broom' }];

function News({ onDone }: { onDone(): void }) {
  const app = useApp(), s = app.getState();
  const list = s.alerts.slice(-14).reverse();
  const open = (a: Alert) => { onDone(); if (a.ratId && s.rats[a.ratId]) app.openRat(a.ratId); };
  return (
    <div class="pop news" role="dialog" aria-label="News">
      {list.length === 0 && <p class="quiet">Nothing yet. All is calm.</p>}
      <ul class="scroll">
        {list.map((a) => (
          <li key={a.id} class={a.read ? '' : 'new'}>
            <button onClick={() => open(a)}><Icon name={ALERT_ICON[a.kind]} size={20} /><span>{a.text}<small>{ago(a.bio, s.time.bio)}</small></span></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TimeBar() {
  const app = useApp(), s = app.getState(), bio = s.time.bio, speed = s.time.speed;
  const [open, setOpen] = useState<'' | 'speed' | 'news'>('');
  const [resume, setResume] = useState(speed === 0 ? 1 : speed);
  const unread = s.alerts.reduce((n, a) => n + (a.read ? 0 : 1), 0);
  if (speed !== 0 && speed !== resume) setResume(speed);
  const set = (v: (typeof SPEEDS)[number]) => { app.commands.setSpeed(v); setOpen(''); app.live.bump(); };
  return (
    <div class="timebar">
      <div class="bar">
        <div class="when"><DayCurve hour={hourOf(bio)} w={52} h={26} /><span><b>{clock(bio)}</b><small>Day {dayNumber(bio)}</small></span></div>
        <button class="iconbtn" aria-label={speed === 0 ? 'Carry on' : 'Pause'} aria-keyshortcuts="P" onClick={() => set(speed === 0 ? resume : 0)}><Icon name={speed === 0 ? 'play' : 'pause'} /></button>
        <button class="pace" aria-haspopup="menu" aria-expanded={open === 'speed'} onClick={() => setOpen(open === 'speed' ? '' : 'speed')}>{SPEED_WORD[speed]}<Icon name="down" size={15} /></button>
        <button class="iconbtn bell" aria-label={unread ? `News, ${unread} unread` : 'News'} aria-expanded={open === 'news'}
          onClick={() => { if (open === 'news') { app.commands.readAlerts(); app.live.bump(); setOpen(''); } else setOpen('news'); }}>
          <Icon name="bell" />{unread > 0 && <i>{unread > 9 ? '9+' : unread}</i>}
        </button>
      </div>
      {open === 'speed' && (
        <div class="pop" role="menu" aria-label="How fast time passes">
          {SPEEDS.map((v) => <button key={v} role="menuitemradio" aria-checked={v === speed} onClick={() => set(v)}>{SPEED_WORD[v]}{v === speed && <Icon name="check" size={18} />}</button>)}
        </div>
      )}
      {open === 'news' && <News onDone={() => { app.commands.readAlerts(); app.live.bump(); setOpen(''); }} />}
    </div>
  );
}

function Tools({ tool, setTool, touch }: Pick<HudProps, 'tool' | 'setTool' | 'touch'>) {
  const [open, setOpen] = useState(false);
  const one = (t: (typeof TOOLS)[number], i: number) => (
    <button key={t.id} role="radio" aria-checked={t.id === tool} aria-label={t.text} aria-keyshortcuts={String(i + 1)} onClick={() => { setTool(t.id); setOpen(false); }}>
      <Icon name={t.id} size={24} /><span>{t.text}</span>{!touch && <kbd>{i + 1}</kbd>}
    </button>
  );
  if (!touch) return <div class="tools" role="radiogroup" aria-label="In your hand">{TOOLS.map(one)}</div>;
  return (
    <div class="tools touch">
      {open && <div class="fan" role="radiogroup" aria-label="In your hand">{TOOLS.map(one)}</div>}
      <button class="held" aria-expanded={open} aria-label={`In your hand: ${TOOLS.find((t) => t.id === tool)!.text}. Change`} onClick={() => setOpen(!open)}><Icon name={open ? 'close' : tool} size={26} /></button>
    </div>
  );
}

export function Notices({ list, drop }: { list: readonly Notice[]; drop(id: number): void }) {
  const app = useApp();
  return (
    <div class="notices" role="status" aria-live="polite">
      {list.map((n) => (
        <button key={n.id} class={`notice n-${n.kind}`} onClick={() => { drop(n.id); if (n.ratId && app.getState().rats[n.ratId]) app.openRat(n.ratId); }}>
          <Icon name={ALERT_ICON[n.kind]} size={20} /><span>{n.text}</span>
        </button>
      ))}
    </div>
  );
}

export function Hud(p: HudProps) {
  return (
    <div class={`hud ${p.panel ? 'withpanel' : ''}`}>
      <TimeBar />
      {p.hint && (
        <div class="hint" role="note"><p>{p.hint}</p><button class="iconbtn" aria-label="Got it" onClick={p.closeHint}><Icon name="close" size={18} /></button></div>
      )}
      <Notices list={p.notices} drop={p.dropNotice} />
      <div class={`prompts ${p.touch ? 'touch' : ''}`}>
        {p.prompts.slice(0, 4).map((q) => (
          <button key={q.key + q.text} onClick={q.act} tabIndex={p.touch ? 0 : -1}>{!p.touch && <kbd>{q.key}</kbd>}<span>{q.text}</span></button>
        ))}
      </div>
      <Tools tool={p.tool} setTool={p.setTool} touch={p.touch} />
    </div>
  );
}
