import type { GameState, RatId } from '../core/types';

interface Entry {
  born: number;
  motherId: RatId | null;
  fatherId: RatId | null;
  coi: number;
}

/**
 * Looks a rat up among the living, the departed and the rats in this week's listings. Parent ids may point outside all
 * of them (a breeder's own rats): such an ancestor is a founder, but the same id in two rats still makes them siblings.
 */
function lookup(s: GameState, id: RatId): Entry | null {
  const r = s.rats[id];
  if (r) return r;
  const g = s.gone[id];
  if (g) return { born: g.born, motherId: g.motherId, fatherId: g.fatherId, coi: 0 };
  for (const l of s.economy.listings) if (l.rat.id === id) return l.rat;
  return null;
}

/**
 * Coefficient of kinship by the recursive tabular method (Wright 1922, Malecot 1948): the chance that one allele drawn
 * from each rat is identical by descent. A litter's inbreeding coefficient equals its parents' kinship.
 */
export function kinship(s: GameState, a: RatId | null, b: RatId | null): number {
  return walk(s, a, b, new Map());
}

function walk(s: GameState, a: RatId | null, b: RatId | null, memo: Map<string, number>): number {
  if (!a || !b) return 0;
  const key = a < b ? `${a}|${b}` : `${b}|${a}`;
  const known = memo.get(key);
  if (known !== undefined) return known;
  memo.set(key, 0); // a damaged save with a loop in its pedigree ends here instead of hanging
  const ea = lookup(s, a),
    eb = lookup(s, b);
  let f = 0;
  if (a === b) {
    f = 0.5 * (1 + inbreeding(s, ea, memo));
  } else if (ea || eb) {
    // Trace back through the younger one: it cannot be an ancestor of the other.
    const youngA = ea !== null && (eb === null || ea.born >= eb.born);
    const young = youngA ? ea : eb!,
      other = youngA ? b : a;
    f = 0.5 * (walk(s, young.motherId, other, memo) + walk(s, young.fatherId, other, memo));
  }
  memo.set(key, f);
  return f;
}

/** From the pedigree, or the coefficient written down for it when that knows of older ancestors. */
function inbreeding(s: GameState, e: Entry | null, memo: Map<string, number>): number {
  return e ? Math.max(e.coi, walk(s, e.motherId, e.fatherId, memo)) : 0;
}

/** Inbreeding coefficient the pups of this pair would have. */
export const litterCoi = (s: GameState, motherId: RatId, fatherId: RatId): number => kinship(s, motherId, fatherId);

/** Plain words for a coefficient. */
export function relatedness(coi: number): string {
  if (coi >= 0.24) return 'closely related (brother and sister, or parent and child)';
  if (coi >= 0.12) return 'half siblings, or as close';
  if (coi >= 0.06) return 'cousins, or as close';
  if (coi > 0.005) return 'distantly related';
  return 'unrelated as far as the records go';
}
