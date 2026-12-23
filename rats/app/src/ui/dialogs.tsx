/** The few things that stop you for a moment: a question, a birth, a goodbye. */
import { useEffect, useRef } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { GameState, Rat, RatId } from '../core/types';
import { useApp, type Ask } from './ctx';
import { MemorialCard } from './apps/rats';
import { Icon } from './icons';
import { Portrait } from './parts';
import { nameOf, plural } from './text';

export type Moment =
  | { kind: 'birth'; motherId: RatId; ids: RatId[] }
  | { kind: 'death'; id: RatId }
  | { kind: 'away'; lines: readonly string[]; ratId: RatId | null };

/** Native modal: the browser keeps focus inside and closes it on Escape. */
function Modal({ children, onClose, label, wide }: { children: ComponentChildren; onClose(): void; label: string; wide?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    if (!d.open) d.showModal();
    // Nothing is chosen beforehand: a key meant for the room must not answer a question that just came up.
    d.focus();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      class={`day modal ${wide ? 'wide' : ''}`}
      aria-label={label}
      onCancel={e => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={e => e.stopPropagation()}
    >
      {children}
    </dialog>
  );
}

export function AskDialog({ ask, onClose }: { ask: Ask; onClose(): void }) {
  return (
    <Modal label={ask.title} onClose={onClose}>
      <h2>{ask.title}</h2>
      <p>{ask.body}</p>
      <div class="row end">
        <button class="btn" onClick={onClose}>
          {ask.no ?? 'Not now'}
        </button>
        {ask.other && (
          <button
            class="btn"
            onClick={() => {
              onClose();
              ask.other!.act();
            }}
          >
            {ask.other.text}
          </button>
        )}
        <button
          class={`btn ${ask.danger ? 'dangerfill' : 'main'}`}
          onClick={() => {
            onClose();
            ask.onYes();
          }}
        >
          {ask.yes}
        </button>
      </div>
    </Modal>
  );
}

/** Whoever would be first at the bars. */
function favourite(s: GameState): RatId | null {
  let best: Rat | null = null;
  for (const id in s.rats) if (!best || s.rats[id]!.trust > best.trust) best = s.rats[id]!;
  return best?.id ?? null;
}

export function MomentDialog({ m, onClose, onSee }: { m: Moment; onClose(): void; onSee(): void }) {
  const s = useApp().getState();
  if (m.kind === 'away') {
    const [first, ...rest] = m.lines,
      face = m.ratId && s.rats[m.ratId] ? m.ratId : favourite(s);
    return (
      <Modal label="While you were away" onClose={onClose}>
        <div class="moment">
          {face && <Portrait of={face} size={116} px={320} />}
          <h2>While you were away</h2>
          {first && <p>{first}</p>}
          {rest.length > 0 && (
            <ul>
              {rest.map(l => (
                <li key={l}>{l}</li>
              ))}
            </ul>
          )}
        </div>
        <div class="row mid">
          <button class="btn main" onClick={onClose}>
            Go and see them
          </button>
        </div>
      </Modal>
    );
  }
  if (m.kind === 'birth') {
    const here = m.ids.filter(id => s.rats[id]).length;
    return (
      <Modal label="A litter is born" onClose={onClose}>
        <div class="moment">
          <Portrait of={m.motherId} size={132} px={320} />
          <h2>
            {nameOf(s, m.motherId)} has had {plural(here || m.ids.length, 'pup')}
          </h2>
          <p>They are pink, blind and very small, and she knows just what to do. Give them quiet and warmth for the first week.</p>
        </div>
        <div class="row end">
          <button class="btn" onClick={onClose}>
            Leave them in peace
          </button>
          <button class="btn main" onClick={onSee}>
            See the litter page
          </button>
        </div>
      </Modal>
    );
  }
  const mem = s.memorials.find(x => x.rat.id === m.id);
  return (
    <Modal label={`Remembering ${nameOf(s, m.id)}`} onClose={onClose} wide>
      {mem ? (
        <MemorialCard m={mem} />
      ) : (
        <div class="moment">
          <Icon name="leaf" size={44} />
          <h2>{nameOf(s, m.id)} has died</h2>
        </div>
      )}
      <div class="row mid">
        <button class="btn" onClick={onClose}>
          Goodbye, {nameOf(s, m.id)}
        </button>
      </div>
    </Modal>
  );
}
