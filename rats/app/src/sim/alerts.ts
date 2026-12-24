import { DAY, type AlertKind, type Bus, type GameState, type RatId } from '../core/types';

/** Alerts kept in the save; older ones fall off the end. */
export const MAX_ALERTS = 120;

export function say(bus: Bus, kind: AlertKind, text: string, ratId: RatId | null = null): void {
  bus.emit('alert', { kind, text, ratId });
}

/** The one place that writes alerts from any module into the save. Installed once by `createCommands`. */
export function recordAlerts(getState: () => GameState, bus: Bus): () => void {
  return bus.on('alert', e => {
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
  if (!on) {
    if (last !== undefined) delete s.marks[key];
    return false;
  }
  if (last !== undefined && s.time.bio - last < repeat) return false;
  s.marks[key] = s.time.bio;
  return true;
}

/** True when this was not said within the last `gap` seconds, whatever happened in between. */
export function again(s: GameState, key: string, gap: number): boolean {
  if (s.time.bio - (s.marks[key] ?? -Infinity) < gap) return false;
  s.marks[key] = s.time.bio;
  return true;
}

const COUNT = ':n';
/**
 * A warning that is repeated while it stays true, each time after twice as long as before (from `every` up to `most` seconds).
 * Returns 0 when there is nothing to say now, else the how-manyeth time this is.
 */
export function nag(s: GameState, key: string, on: boolean, every: number, most = 28 * DAY): number {
  const m = s.marks,
    n = m[key + COUNT] ?? 0;
  if (!on) {
    if (n) {
      delete m[key];
      delete m[key + COUNT];
    }
    return 0;
  }
  if (n && s.time.bio - m[key]! < Math.min(most, every * 2 ** (n - 1))) return 0;
  m[key] = s.time.bio;
  return (m[key + COUNT] = n + 1);
}
/** The wording for the nth time: the first line first, after that the others in turn. */
export const turn = (n: number, lines: readonly string[]): string =>
  n === 1 || lines.length < 2 ? lines[0]! : lines[1 + ((n - 2) % (lines.length - 1))]!;
/** "Pip and Moss", "Pip, Moss and 4 others". */
export function together(names: readonly string[]): string {
  const [a, b, c] = names;
  if (names.length < 4) return c ? `${a}, ${b} and ${c}` : b ? `${a} and ${b}` : a!;
  return `${a}, ${b} and ${names.length - 2} others`;
}
