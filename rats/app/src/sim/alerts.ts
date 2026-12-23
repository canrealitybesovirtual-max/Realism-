import type { AlertKind, Bus, GameState, RatId } from '../core/types';

/** Alerts kept in the save; older ones fall off the end. */
export const MAX_ALERTS = 120;

export function say(bus: Bus, kind: AlertKind, text: string, ratId: RatId | null = null): void {
  bus.emit('alert', { kind, text, ratId });
}

/** The one place that writes alerts from any module into the save. Installed once by `createCommands`. */
export function recordAlerts(getState: () => GameState, bus: Bus): () => void {
  return bus.on('alert', (e) => {
    const s = getState();
    s.alerts.push({ id: s.next++, bio: s.time.bio, kind: e.kind, text: e.text, ratId: e.ratId, read: false });
    if (s.alerts.length > MAX_ALERTS) s.alerts.splice(0, s.alerts.length - MAX_ALERTS);
  });
}

/**
 * True the first time something is so, and again after `repeat` seconds while it stays so. Call with on = false when it is
 * over, and the next time counts as new.
 */
export function firstTime(s: GameState, key: string, on: boolean, repeat = Infinity): boolean {
  const last = s.marks[key];
  if (!on) { if (last !== undefined) delete s.marks[key]; return false; }
  if (last !== undefined && s.time.bio - last < repeat) return false;
  s.marks[key] = s.time.bio;
  return true;
}
