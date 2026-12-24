import type { Bus, GameState, SaveStore } from '../core/types';

const EVERY = 30_000,
  SOON = 1500;

export interface Autosave {
  /** Save now, for example after an import or before leaving. */ now(): Promise<void>;
  stop(): void;
}

/** Saves every half minute, shortly after anything worth keeping, and at once when the page is hidden or closed. */
export function autosave(getState: () => GameState | null, store: SaveStore, bus: Bus): Autosave {
  let soon: ReturnType<typeof setTimeout> | null = null,
    told = '';
  const now = async (): Promise<void> => {
    if (soon) {
      clearTimeout(soon);
      soon = null;
    }
    const s = getState();
    if (!s) return;
    try {
      await store.save(s);
      told = '';
    } catch (e) {
      // Say it once, not every half minute.
      const text = e instanceof Error ? e.message : String(e);
      if (text !== told) {
        told = text;
        bus.emit('alert', { kind: 'info', text, ratId: null });
      }
    }
  };
  const later = () => {
    soon ??= setTimeout(() => void now(), SOON);
  };
  const hide = () => {
    if (document.hidden) void now();
  };
  const leave = () => void now();
  // A hidden window has already saved and stands still, so there is nothing to write until it is back.
  const timer = setInterval(() => {
    if (!document.hidden) void now();
  }, EVERY);
  const off = [
    bus.on('born', later),
    bus.on('died', later),
    bus.on('adopted', later),
    bus.on('rehomed', later),
    bus.on('mazeDone', later),
    bus.on('changed', e => {
      if (e.what !== 'time' && e.what !== 'rats') later();
    }),
  ];
  document.addEventListener('visibilitychange', hide);
  addEventListener('pagehide', leave);
  return {
    now,
    stop() {
      clearInterval(timer);
      if (soon) clearTimeout(soon);
      off.forEach(f => f());
      document.removeEventListener('visibilitychange', hide);
      removeEventListener('pagehide', leave);
    },
  };
}
