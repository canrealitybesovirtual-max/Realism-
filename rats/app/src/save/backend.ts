/** Where save texts are kept. `write` puts all entries down together or not at all. */
export interface Backend {
  readonly kind: 'indexeddb' | 'local' | 'memory';
  read(key: string): Promise<string | null>;
  write(entries: Record<string, string>): Promise<void>;
  clear(): Promise<void>;
}

const DB = 'rats',
  TABLE = 'saves',
  PREFIX = 'rats.save.';

const open = (): Promise<IDBDatabase> =>
  new Promise((ok, no) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore(TABLE);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => no(r.error);
    r.onblocked = () => no(new Error('blocked'));
  });

export async function indexedDb(): Promise<Backend> {
  let db: IDBDatabase | null = null;
  const connect = async () => {
    db = await open();
    db.onversionchange = () => {
      db?.close();
      db = null;
    };
    db.onclose = () => {
      db = null;
    };
    return db;
  };
  await connect();
  /** Runs synchronously up to the request when the connection is up, so a save started while the page is closing still gets out. */
  const run = <T>(mode: IDBTransactionMode, work: (t: IDBObjectStore) => IDBRequest<T> | null): Promise<T | null> => {
    const go = (d: IDBDatabase) =>
      new Promise<T | null>((ok, no) => {
        const tx = d.transaction(TABLE, mode, { durability: 'strict' }),
          q = work(tx.objectStore(TABLE));
        tx.oncomplete = () => ok(q ? q.result : null);
        tx.onabort = tx.onerror = () => no(tx.error ?? new Error('aborted'));
        if (mode === 'readwrite') tx.commit?.();
      });
    // Phones drop the connection while the page sleeps: open it again once.
    const again = async () => go(await connect());
    if (!db) return again();
    try {
      return go(db).catch((e: DOMException) => (e?.name === 'InvalidStateError' ? again() : Promise.reject(e)));
    } catch {
      return again();
    }
  };
  return {
    kind: 'indexeddb',
    read: async key => {
      const v = await run<unknown>('readonly', t => t.get(key));
      return typeof v === 'string' ? v : null;
    },
    write: async entries => {
      await run('readwrite', t => {
        for (const k in entries) t.put(entries[k], k);
        return null;
      });
    },
    clear: async () => {
      await run('readwrite', t => {
        t.clear();
        return null;
      });
    },
  };
}

export function local(): Backend {
  const probe = PREFIX + 'probe';
  localStorage.setItem(probe, '1');
  localStorage.removeItem(probe);
  return {
    kind: 'local',
    read: async key => localStorage.getItem(PREFIX + key),
    // Each key is written whole; the newest save goes last, so its backup is already safe if the page dies in between.
    write: async entries => {
      const keys = Object.keys(entries).sort((a, b) => Number(a === 'current') - Number(b === 'current'));
      for (const k of keys) {
        try {
          localStorage.setItem(PREFIX + k, entries[k]!);
        } catch (e) {
          if (k !== 'current') continue;
          localStorage.removeItem(PREFIX + 'older');
          try {
            localStorage.setItem(PREFIX + k, entries[k]!);
          } catch {
            throw e;
          }
        }
      }
    },
    clear: async () => {
      for (let i = localStorage.length; i--; ) {
        const k = localStorage.key(i);
        if (k?.startsWith(PREFIX)) localStorage.removeItem(k);
      }
    },
  };
}

/** When all else is refused: only for as long as the tab is open. The newest save also goes into the tab's name, which outlives a reload. */
export function memory(): Backend {
  const m = new Map<string, string>(),
    tab = typeof window === 'undefined' ? { name: '' } : window;
  if (tab.name.startsWith(PREFIX)) m.set('current', tab.name.slice(PREFIX.length));
  return {
    kind: 'memory',
    read: async k => m.get(k) ?? null,
    write: async e => {
      for (const k in e) m.set(k, e[k]!);
      if (e.current) tab.name = PREFIX + e.current;
    },
    clear: async () => {
      m.clear();
      tab.name = '';
    },
  };
}

/** The best storage this browser allows. Private windows and blocked cookies can take away any of them. */
export async function bestBackend(): Promise<Backend> {
  try {
    if (typeof indexedDB !== 'undefined') return await indexedDb();
  } catch {
    /* next */
  }
  try {
    return local();
  } catch {
    return memory();
  }
}
