import type { GameState, SaveStore } from '../core/types';
import { bestBackend, type Backend } from './backend';
import { packGame, SaveError, seal, unseal } from './codec';
import { migrate, type Opened } from './migrate';
import { takeOver } from './windows';

/** An older copy is kept this far apart (ms), in case a problem is only noticed after a few autosaves. */
const OLDER_EVERY = 3600_000;

export interface StoreOptions {
  /** Shows one plain sentence to the player (a toast). */
  say?: (text: string) => void;
  backend?: () => Promise<Backend>;
  now?: () => number;
  /** Another window wants to go on from here: save now. */
  flush?: () => Promise<void>;
  /** The first save of this visit is down. */
  first?: () => void;
}

/**
 * Keeps the game in the browser: the current save, the one before it and one about an hour old, each sealed with a checksum.
 * Loading takes the newest one that is whole.
 */
export function createStore(options: StoreOptions = {}): SaveStore {
  const say = options.say ?? (() => undefined),
    now = options.now ?? Date.now;
  let where: Backend | null = null,
    last: string | null = null,
    olderAt = 0,
    refused: string | null = null,
    written = false,
    busy: Promise<void> = Promise.resolve(),
    pending = 0;
  const ready: Promise<Backend> = (options.backend ?? bestBackend)().then(b => {
    if (b.kind === 'memory')
      say('This browser does not let the game keep a save. Your home lasts as long as this tab: use Export in the settings before you close it.');
    return (where = b);
  });

  // Two windows on one save would undo each other. The newest window takes over: it asks the others to write down where they are, waits
  // for that, and from then on they no longer save.
  const mine = takeOver(
    async () => options.flush?.(),
    () => {
      refused = 'The game is open in another window now, so this one has stopped saving. Reload here to carry on in this one.';
      say(refused);
    },
  ).catch(() => undefined);

  const read = async (b: Backend, key: string): Promise<{ text: string | null; opened: Opened | null; error: unknown }> => {
    const text = await b.read(key);
    if (text === null) return { text, opened: null, error: null };
    try {
      return { text, opened: migrate(JSON.parse(unseal(text))), error: null };
    } catch (error) {
      return { text, opened: null, error };
    }
  };
  /** Text whose checksum fails may still hold a readable game once every field is checked. */
  const salvage = (text: string): Opened | null => {
    try {
      return migrate(JSON.parse(text.slice(text.indexOf('\n') + 1)));
    } catch {
      return null;
    }
  };

  const write = async (s: GameState): Promise<void> => {
    if (refused) throw new SaveError(refused);
    s.time.savedAt = now();
    const text = seal(packGame(s)),
      entries: Record<string, string> = { current: text };
    if (last) {
      entries.previous = last;
      if (now() - olderAt > OLDER_EVERY) {
        entries.older = last;
        olderAt = now();
      }
    }
    try {
      await (where ?? (await ready)).write(entries);
    } catch (e) {
      throw new SaveError(
        (e as DOMException)?.name === 'QuotaExceededError'
          ? 'There is no room left on this device to save the game. Free some space, or use Export in the settings.'
          : 'The game could not be saved just now. It will try again shortly.',
      );
    }
    if (!written) options.first?.();
    written = true;
    last = text;
  };

  return {
    async load() {
      await mine;
      const b = where ?? (await ready),
        found: string[] = [];
      for (const key of ['current', 'previous', 'older']) {
        const r = await read(b, key);
        if (r.text === null) continue;
        if (r.opened) {
          last = r.text;
          olderAt = now();
          if (found.length) say('The last save was damaged, so the game went back to the one before it.');
          return r.opened.state;
        }
        // Never touch a save this version does not understand.
        if (r.error instanceof SaveError && /newer version/.test(r.error.message)) {
          refused = r.error.message;
          throw r.error;
        }
        found.push(r.text);
      }
      for (const text of found) {
        const o = salvage(text);
        if (o) {
          say('The save was damaged. Most of it could be mended, so have a look that everything is right.');
          return o.state;
        }
      }
      if (found.length) {
        await b.write({ broken: found[0]! });
        say('The save could not be read, so a new game was started. The damaged copy is kept in this browser.');
      }
      return null;
    },
    // One at a time and in order. With nothing waiting it starts at once, which matters while the page is closing.
    save(s) {
      const job = pending ? busy.then(() => write(s)) : write(s);
      pending++;
      busy = job
        .catch(() => undefined)
        .finally(() => {
          pending--;
        });
      return job;
    },
    toText: s => seal(packGame(s)),
    fromText(t) {
      const json = unseal(t);
      let raw: unknown;
      try {
        raw = JSON.parse(json);
      } catch {
        throw new SaveError('This save has been changed or damaged on the way, so it cannot be opened safely.');
      }
      return migrate(raw).state;
    },
    async clear() {
      await busy;
      await (where ?? (await ready)).clear();
      last = null;
      if (refused && /newer version/.test(refused)) refused = null;
    },
  };
}
