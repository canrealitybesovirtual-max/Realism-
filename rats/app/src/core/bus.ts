import type { Bus, Events } from './types';

export function makeBus(): Bus {
  const subs = new Map<keyof Events, Set<(e: never) => void>>();
  return {
    on(k, f) {
      let set = subs.get(k);
      if (!set) subs.set(k, (set = new Set()));
      set.add(f as (e: never) => void);
      return () => set.delete(f as (e: never) => void);
    },
    emit(k, e) {
      const set = subs.get(k);
      if (set) for (const f of set) (f as (e: Events[typeof k]) => void)(e);
    },
  };
}
