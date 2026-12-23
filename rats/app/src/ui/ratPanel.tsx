/** The selected rat, docked at the side of the room (a bottom sheet on narrow phones). */
import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { RatId, TrickId } from '../core/types';
import { useApp } from './ctx';
import { Icon } from './icons';
import { Meter, Portrait } from './parts';
import { HealthLine, NameEdit, NeedsList, SkillList, SocialLines, TrustLine, WHERE_WORD } from './ratFacts';
import { ageOf, sexWord, TRICK_SHORT } from './text';

const CUES: readonly TrickId[] = ['come', 'spin', 'stand', 'fetch', 'jump', 'lever'];

export function RatPanel({ id, sheet, onClose, onVet, onDock }: { id: RatId; sheet: boolean; onClose(): void; onVet(): void; onDock(px: number, full: boolean): void }) {
  const app = useApp(), s = app.getState(), rat = s.rats[id];
  const [open, setOpen] = useState(false), box = useRef<HTMLElement>(null), drag = useRef<number | null>(null);
  useEffect(() => setOpen(false), [id]);
  useLayoutEffect(() => { onDock(sheet && box.current ? box.current.offsetHeight : 0, sheet && open); });
  useEffect(() => () => onDock(0, false), []);
  if (!rat) return null;
  const player = app.player(), now = s.time.bio, training = player.tool === 'clicker' || player.tool === 'treat';
  const full = !sheet || open;
  const down = (e: PointerEvent) => { drag.current = e.clientY; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); };
  const up = (e: PointerEvent) => {
    if (drag.current === null) return;
    const dy = e.clientY - drag.current; drag.current = null;
    if (dy < -24) setOpen(true); else if (dy > 24) { if (open) setOpen(false); else onClose(); } else setOpen(!open);
  };
  return (
    <aside ref={box} class={`ratpanel ${sheet ? 'sheet' : ''} ${full ? 'full' : ''}`} aria-label={rat.name}>
      {sheet && <button class="grip" aria-label={open ? 'Show less' : 'Show more'} aria-expanded={open} onPointerDown={down} onPointerUp={up} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') setOpen(!open); }}><i /></button>}
      <header>
        <Portrait of={id} size={sheet ? 60 : 76} />
        <div>
          <NameEdit rat={rat} />
          <p>{sexWord(rat.sex)}, {ageOf(rat, now)}</p>
          {full && <p>{rat.coat.name}</p>}
        </div>
        <button class="iconbtn x" aria-label="Close" onClick={onClose}><Icon name="close" /></button>
      </header>
      <p class="says">{app.minds().describe(id)}</p>
      {training && (
        <div class="cues" role="group" aria-label="Give a cue">
          {CUES.map((t) => <button key={t} onClick={() => player.cue(t)}><span>{TRICK_SHORT[t]}</span><Meter v={rat.skills[t]?.level ?? 0} tone="accent" label={`How sure of ${TRICK_SHORT[t]}`} /></button>)}
        </div>
      )}
      {full && (
        <div class="scroll body">
          <NeedsList rat={rat} />
          <section><TrustLine rat={rat} /><HealthLine rat={rat} /></section>
          <section><SocialLines rat={rat} /></section>
          <section><SkillList rat={rat} /></section>
          <footer><span>{WHERE_WORD[rat.where]}</span><button class="btn small" onClick={onVet}><Icon name="vet" size={18} />See the vet</button></footer>
        </div>
      )}
    </aside>
  );
}
