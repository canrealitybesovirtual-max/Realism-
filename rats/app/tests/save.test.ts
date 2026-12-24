import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory } from 'fake-indexeddb';
import { makeBus } from '../src/core/bus';
import { makeRng } from '../src/core/rng';
import { newGame } from '../src/core/state';
import { DAY, SAVE_VERSION, type GameState } from '../src/core/types';
import { autosave } from '../src/save/autosave';
import { indexedDb, local, memory, type Backend } from '../src/save/backend';
import { pack, seal, unseal } from '../src/save/codec';
import { migrate, STEPS, type Raw, type Step } from '../src/save/migrate';
import { createStore } from '../src/save/store';
import { WorldModel } from '../src/world/model';
import { map } from './worldkit';

const plain = (s: GameState) => JSON.parse(pack(s)) as Raw;
/** A few weeks in: every optional corner of the state filled at least once. */
function lived(): GameState {
  const s = newGame(4242),
    [a, b] = Object.values(s.rats) as [GameState['rats'][string], GameState['rats'][string]];
  s.time.bio += 20 * DAY;
  a.illness = { kind: 'mites', since: s.time.bio - DAY, severity: 0.31234567, treated: true };
  a.pregnancy = { fatherId: b.id, sire: b.genome, conceived: s.time.bio - 5 * DAY, due: s.time.bio + 17 * DAY, litter: 9, coi: 0.01 };
  a.skills = { spin: { level: 0.4, trials: 31, lastBio: s.time.bio }, come: { level: 0.9, trials: 80, lastBio: s.time.bio } };
  a.places.push({ x: -2.4, y: 0.81, z: -0.05, zone: 'cage', kind: 'food', value: 0.7, bio: s.time.bio });
  a.learn = { q: { 'spin|spin': 0.123456789 }, seen: [1, 2, 3] };
  s.memorials.push({
    rat: { id: 'r0', name: 'Old Biscuit', sex: 'm', coat: b.coat, born: 0, motherId: null, fatherId: null, source: 'bred' },
    died: 5,
    cause: 'old age',
    words: 'He liked the hammock.\nAnd peas.',
    photo: 'data:image/webp;base64,AAAA',
  });
  s.maze.runs.push({ ratId: a.id, bio: 9, seconds: 22.5, length: 4.2, errors: 3, path: [0, 0.5, 1, 1.5] });
  s.alerts.push({ id: 1, bio: 3, kind: 'care', text: 'The bottle is nearly empty.', ratId: null, read: false });
  s.economy.ledger.push({ bio: 1, kind: 'vet', label: 'Check-up', amount: -18 });
  s.economy.requests.push({
    id: 'q900',
    home: 'The Marsh family',
    about: 'Two children.',
    wants: { sex: 'f', maxAgeDays: 200, minTrust: 0.6, trick: 'come', pairs: true },
    pays: 35,
    until: s.time.bio + DAY,
    good: true,
  });
  s.next = 1000;
  return s;
}

let said: string[];
const say = (t: string) => {
  said.push(t);
};
beforeEach(() => {
  said = [];
  globalThis.indexedDB = new IDBFactory();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('round trip', () => {
  it('leaves a healthy game untouched', () => {
    for (const s of [newGame(1), newGame(77), lived()]) {
      const raw = plain(s),
        { state, mended } = migrate(raw);
      expect(mended).toEqual([]);
      expect(plain(state)).toEqual(raw);
    }
  });
  it('remembers a lid that stands open, and only on a nest box', () => {
    const s = newGame(3),
      box = s.items.find(i => i.kind === 'nestBox')!,
      bowl = s.items.find(i => i.kind === 'foodBowl')!;
    box.lid = true;
    bowl.lid = true;
    const { state } = migrate(plain(s));
    expect(state.items.find(i => i.id === box.id)!.lid).toBe(true);
    expect('lid' in state.items.find(i => i.id === bowl.id)!).toBe(false);
  });
  it('saves to IndexedDB and loads it back in a new session', async () => {
    const s = lived();
    await createStore({ now: () => 123456 }).save(s);
    const back = await createStore({ say }).load();
    expect(plain(back!)).toEqual(plain(s));
    expect(back!.time.savedAt).toBe(123456);
    expect(said).toEqual([]);
  });
  it('starts empty and can be cleared', async () => {
    const st = createStore();
    expect(await st.load()).toBeNull();
    await st.save(newGame(3));
    await st.clear();
    expect(await createStore().load()).toBeNull();
  });
  it('rounds floats but keeps whole numbers and infinities', () => {
    expect(pack({ a: 0.123456789, b: 123456789012, c: -Infinity, d: NaN, e: -0.0000001, f: 0xfffffff1 })).toBe(
      '{"a":0.12346,"b":123456789012,"c":-1000000000000000,"d":null,"e":0,"f":4294967281}',
    );
  });
});

describe('text export', () => {
  const st = createStore();
  it('survives a mail program', () => {
    const s = lived(),
      t = st.toText(s);
    expect(plain(st.fromText(`\uFEFF  ${t.replace('\n', '\r\n')}\r\n\r\n`))).toEqual(plain(s));
  });
  it('refuses text that is cut off, changed or something else, in plain words', () => {
    const t = st.toText(lived());
    expect(() => st.fromText(t.slice(0, t.length - 40))).toThrow(/cut off/);
    expect(() => st.fromText(t.split('\n')[0]!)).toThrow(/cut off/);
    expect(() => st.fromText(t.replace('"money":80', '"money":99'))).toThrow(/changed or damaged/);
    expect(() => st.fromText(t + 'x')).toThrow(/changed or damaged/);
    expect(() => st.fromText('hello')).toThrow(/not a saved game/);
    expect(() => st.fromText('')).toThrow(/not a saved game/);
    expect(() => st.fromText(t.replace('RATS-SAVE 1', 'RATS-SAVE 2'))).toThrow(/newer version/);
  });
  it('any single changed character is noticed', () => {
    const t = seal(pack(newGame(5))),
      nl = t.indexOf('\n');
    for (let i = nl + 1; i < t.length; i += 997) expect(() => unseal(t.slice(0, i) + (t[i] === 'a' ? 'b' : 'a') + t.slice(i + 1))).toThrow();
  });
});

describe('migration', () => {
  // A pretend version 0: rats in an array, one flat purse, hours instead of seconds.
  const old = () => {
    const s = plain(newGame(11)),
      v0: Raw = { ...s, rats: Object.values(s.rats as object), purse: 64, clock: 41.5 };
    delete v0.version;
    delete v0.time;
    (v0.economy as Raw).money = undefined;
    return v0;
  };
  const steps: Step[] = [
    {
      from: 0,
      about: 'rats by id, clock in seconds, money in economy',
      up: s => {
        const { rats, purse, clock, economy, ...rest } = s;
        return {
          ...rest,
          rats: Object.fromEntries((rats as Raw[]).map(r => [r.id, r])),
          economy: { ...(economy as Raw), money: purse },
          time: { bio: (clock as number) * 3600, speed: 1, savedAt: 5 },
        };
      },
    },
  ];
  it('runs the steps in order and lands on the current version', () => {
    const input = old(),
      frozen = JSON.stringify(input),
      { state, from, mended } = migrate(input, [...steps, ...STEPS]);
    expect([from, state.version, state.economy.money, state.time.bio]).toEqual([0, SAVE_VERSION, 64, 41.5 * 3600]);
    expect(Object.keys(state.rats)).toHaveLength(2);
    expect(mended).toEqual([]);
    expect(JSON.stringify(input)).toBe(frozen);
  });
  it('takes the cage with all that is in it to where it stands now, and nothing else', () => {
    const now = plain(lived()),
      was = structuredClone(now),
      back = (o: Raw, k = 'z') => {
        o[k] = Math.round(((o[k] as number) + 0.45) * 1e5) / 1e5;
      };
    was.version = 1;
    for (const i of was.items as Raw[]) back(i);
    for (const r of Object.values(was.rats as Record<string, Raw>)) {
      back(r.pos as Raw, '2');
      (r.places as Raw[]).forEach(p => back(p));
    }
    const out = { id: 'i900', kind: 'ball', zone: 'floor', x: 0, y: 0.01, z: 0.8, yaw: 0, wear: 0, amount: 0, variant: 0 };
    (now.items as Raw[]).push({ ...out });
    (was.items as Raw[]).push({ ...out });
    (now.player as Raw).pos = [-1.72, 0.01, 0];
    (was.player as Raw).pos = [-1.72, 0.01, 0.45];
    const { state, mended } = migrate(was);
    expect(mended).toEqual([]);
    expect(plain(state)).toEqual(now);
    (was.player as Raw).pos = [0.9, 0.01, 1.2];
    expect(migrate(was).state.player.pos).toEqual([0.9, 0.01, 1.2]);
  });
  it('finds another spot on the floor for what lay where the table stands now', () => {
    const was = plain(newGame(4));
    was.version = 1;
    const floor: [string, number, number][] = [
      ['ball', -2.5, -0.3],
      ['nestBox', -2.2, 0.5],
      ['ball', -2.58, -0.82],
      ['chewBlock', -2.2, -0.5],
      ['ball', -2.24, -0.52],
      ['foodBowl', -2.4, -0.8],
    ];
    floor.forEach(([kind, x, z], i) =>
      (was.items as Raw[]).push({ id: `f${i}`, kind, zone: 'floor', x, y: 0.01, z, yaw: 0, wear: 0, amount: 10, variant: 0 }),
    );
    const { state } = migrate(was),
      m = new WorldModel(map, makeBus(), makeRng(1)),
      clear = (x: number, z: number) => m.ground('floor')!.clear(x, z);
    expect(floor.filter(([, x, z]) => clear(x, z) <= 0).length).toBeGreaterThan(0);
    m.sync(state);
    for (const i of state.items.filter(i => i.id[0] === 'f')) {
      expect(m.get(i.id), i.kind).toBeTruthy();
      expect(clear(i.x, i.z), `${i.kind} stands in something`).toBeGreaterThan(0.01);
    }
  });
  it('chains several steps', () => {
    const order: number[] = [],
      mk = (from: number): Step => ({
        from,
        about: '',
        up: s => {
          order.push(from);
          return from === 0 ? steps[0]!.up(s) : s;
        },
      });
    migrate(old(), [mk(2), mk(0), mk(1)], 3);
    expect(order).toEqual([0, 1, 2]);
  });
  it('refuses a gap, a future version and nonsense', () => {
    expect(() => migrate(old())).toThrow(/early test version/);
    expect(() => migrate({ ...plain(newGame(1)), version: SAVE_VERSION + 1 })).toThrow(/newer version/);
    expect(() => migrate({ version: 'x' })).toThrow(/which version/);
    for (const x of [null, 4, 'a', []]) expect(() => migrate(x)).toThrow(/empty or unreadable/);
  });
});

describe('repair', () => {
  it('mends single fields and keeps everything else', () => {
    const s = plain(lived()),
      id = Object.keys(s.rats as object)[0]!,
      r = (s.rats as Record<string, Raw>)[id]!;
    r.trust = 7;
    r.pos = [null, 0, 0];
    delete r.needs;
    (r.genome as { loci: Raw }).loci.C = ['zz', 'C'];
    r.weight = null;
    r.coat = { name: 'x' };
    (s.settings as Raw).fov = 'wide';
    (s.items as Raw[])[1]!.kind = 'dragon';
    s.next = 2;
    const { state, mended } = migrate(s),
      m = state.rats[id]!;
    expect(m.name).toBe(r.name);
    expect(m.trust).toBe(1);
    expect(m.pos).toEqual([0, 0, 0]);
    expect(Object.values(m.needs).every(x => x >= 0 && x <= 1)).toBe(true);
    expect(m.weight).toBeGreaterThan(0.1);
    expect(m.genome.loci.C).toHaveLength(2);
    expect(m.genome.loci.A).toEqual((r.genome as { loci: Raw }).loci.A);
    expect(typeof m.coat.name).toBe('string');
    expect(m.skills.come!.trials).toBe(80);
    expect(state.settings.fov).toBe(62);
    expect(state.items).toHaveLength((s.items as Raw[]).length - 1);
    expect(state.next).toBeGreaterThan(900);
    expect(mended).toEqual(
      expect.arrayContaining([`rats.${id}.trust`, `rats.${id}.pos`, `rats.${id}.genome.loci.C`, 'settings.fov', 'items[1]', 'next']),
    );
  });
  it('gives a playable game back from almost nothing', () => {
    const { state } = migrate({ version: 1 });
    expect(migrate(plain(state)).mended).toEqual([]);
  });
  it('survives random damage anywhere', () => {
    const base = plain(lived());
    let n = 0;
    const rnd = () => (n = (n * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let k = 0; k < 400; k++) {
      const s = structuredClone(base);
      let o: Raw = s;
      for (;;) {
        const keys = Object.keys(o).filter(x => !(o === s && x === 'version'));
        if (!keys.length) break;
        const key = keys[Math.floor(rnd() * keys.length)]!,
          v = o[key];
        if (typeof v === 'object' && v && rnd() < 0.75) {
          o = v as Raw;
          continue;
        }
        o[key] = [null, 'junk', -5, {}, [], 1e300, true][Math.floor(rnd() * 7)];
        break;
      }
      const { state } = migrate(s);
      expect(migrate(plain(state)).mended).toEqual([]);
      if (typeof s.rats === 'object' && s.rats && Object.keys(s.rats).length) expect(Object.keys(state.rats).length).toBeGreaterThan(0);
    }
  }, 30000);
});

describe('backups', () => {
  const put = async (b: Backend, key: string, change: (t: string) => string) => b.write({ [key]: change((await b.read(key))!) });
  it('falls back to the save before a damaged one', async () => {
    const st = createStore(),
      s = newGame(8);
    await st.save(s);
    s.economy.money = 55;
    await st.save(s);
    s.economy.money = 66;
    await st.save(s);
    const b = await indexedDb();
    await put(b, 'current', t => t.slice(0, 900));
    expect((await createStore({ say }).load())!.economy.money).toBe(55);
    expect(said[0]).toMatch(/went back to the one before/);
  });
  it('mends the newest readable copy when every checksum fails', async () => {
    const s = newGame(8),
      st = createStore();
    s.economy.money = 77;
    await st.save(s);
    await put(await indexedDb(), 'current', t => t.replace('"money":77', '"money":78'));
    expect((await createStore({ say }).load())!.economy.money).toBe(78);
    expect(said[0]).toMatch(/could be mended/);
  });
  it('keeps an unreadable save aside and starts anew', async () => {
    const b = await indexedDb();
    await b.write({ current: 'garbage' });
    expect(await createStore({ say }).load()).toBeNull();
    expect(await b.read('broken')).toBe('garbage');
  });
  it('never overwrites a save from the future', async () => {
    const b = await indexedDb(),
      text = seal(pack({ ...newGame(1), version: 99 }));
    await b.write({ current: text });
    const st = createStore();
    await expect(st.load()).rejects.toThrow(/newer version/);
    await expect(st.save(newGame(2))).rejects.toThrow(/newer version/);
    expect(await b.read('current')).toBe(text);
    await st.clear();
    await st.save(newGame(2));
    expect((await createStore().load())!.seed).toBe(2);
  });
  it('keeps the old save whole when a write fails', async () => {
    const m = memory();
    let fail = false;
    const st = createStore({
      backend: async () => ({
        ...m,
        kind: 'indexeddb',
        write: async e => {
          if (fail) throw new DOMException('full', 'QuotaExceededError');
          await m.write(e);
        },
      }),
    });
    const s = newGame(1);
    await st.save(s);
    const before = await m.read('current');
    fail = true;
    await expect(st.save(s)).rejects.toThrow(/no room left/);
    expect(await m.read('current')).toBe(before);
  });
  it('writes in order when saves overlap', async () => {
    const m = memory(),
      st = createStore({ backend: async () => m }),
      s = newGame(1);
    const jobs = [1, 2, 3].map(x => {
      s.economy.money = x;
      return st.save(s);
    });
    s.economy.money = 4;
    await Promise.all(jobs);
    await st.save(s);
    expect(JSON.parse(unseal((await m.read('current'))!)).economy.money).toBe(4);
  });
});

describe('when the browser gives less', () => {
  const fakeLocal = (room = Infinity) => {
    const m = new Map<string, string>();
    return {
      get length() {
        return m.size;
      },
      key: (i: number) => [...m.keys()][i] ?? null,
      getItem: (k: string) => m.get(k) ?? null,
      removeItem: (k: string) => void m.delete(k),
      setItem: (k: string, v: string) => {
        let n = v.length;
        for (const [q, t] of m) if (q !== k) n += t.length;
        if (n > room) throw new DOMException('full', 'QuotaExceededError');
        m.set(k, v);
      },
    };
  };
  const noDb = () =>
    vi.stubGlobal('indexedDB', {
      open() {
        throw new DOMException('no', 'SecurityError');
      },
    });
  it('uses localStorage without IndexedDB, and makes room for the newest save', async () => {
    noDb();
    vi.stubGlobal('localStorage', fakeLocal());
    const st = createStore({ say }),
      s = newGame(6);
    await st.save(s);
    s.economy.money = 31;
    await st.save(s);
    expect((await createStore().load())!.economy.money).toBe(31);
    expect(said).toEqual([]);
    await local().clear();
    expect(await createStore().load()).toBeNull();
    vi.stubGlobal('localStorage', fakeLocal(pack(s).length * 1.5));
    const tight = createStore();
    await tight.save(s);
    s.economy.money = 32;
    await tight.save(s);
    expect((await createStore().load())!.economy.money).toBe(32);
  });
  it('falls back to memory and says so', async () => {
    noDb();
    vi.stubGlobal('localStorage', {
      setItem() {
        throw new Error('denied');
      },
    });
    const st = createStore({ say });
    await st.save(newGame(9));
    expect((await st.load())!.seed).toBe(9);
    expect(said[0]).toMatch(/Export/);
  });
});

describe('autosave', () => {
  it('saves on a timer, after events, and when the page goes away; complains once', async () => {
    vi.useFakeTimers();
    const doc = Object.assign(new EventTarget(), { hidden: false }),
      win = new EventTarget();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('addEventListener', win.addEventListener.bind(win));
    vi.stubGlobal('removeEventListener', win.removeEventListener.bind(win));
    const bus = makeBus(),
      heard: string[] = [];
    bus.on('alert', a => heard.push(a.text));
    let saves = 0,
      fail = false;
    const s = newGame(1),
      a = autosave(
        () => s,
        {
          ...createStore({ backend: async () => memory() }),
          save: async () => {
            if (fail) throw new Error('Full.');
            saves++;
          },
        },
        bus,
      );
    await vi.advanceTimersByTimeAsync(30_000);
    expect(saves).toBe(1);
    bus.emit('changed', { what: 'economy' });
    bus.emit('adopted', { id: 'r1' });
    await vi.advanceTimersByTimeAsync(2000);
    expect(saves).toBe(2);
    doc.hidden = true;
    doc.dispatchEvent(new Event('visibilitychange'));
    await vi.advanceTimersByTimeAsync(90_000);
    expect(saves).toBe(3);
    win.dispatchEvent(new Event('pagehide'));
    await vi.advanceTimersByTimeAsync(1);
    expect(saves).toBe(4);
    doc.hidden = false;
    fail = true;
    await vi.advanceTimersByTimeAsync(90_000);
    expect(heard).toEqual(['Full.']);
    a.stop();
    fail = false;
    await vi.advanceTimersByTimeAsync(90_000);
    expect(saves).toBe(4);
  });
});
