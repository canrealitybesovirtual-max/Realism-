/** Family tree from the real records: three generations up, children below, with rats who have died or moved away still in place. */
import type { GameState, Rat, RatId } from '../core/types';
import { useApp } from './ctx';
import { Icon } from './icons';
import { useNav } from './nav';
import { ageOf } from './text';

export interface Kin {
  id: RatId;
  name: string;
  sex: Rat['sex'];
  coat: string;
  born: number;
  motherId: RatId | null;
  fatherId: RatId | null;
  fate: 'here' | 'died' | 'rehomed' | 'outside';
}
/** Ids beginning with `o` are the sellers' own rats, kept by the market so trees reach back a step. */
export function kin(s: GameState, id: RatId | null): Kin | null {
  if (!id) return null;
  const r = s.rats[id],
    g = s.gone[id],
    k = r ?? g;
  return k
    ? {
        id,
        name: k.name,
        sex: k.sex,
        coat: k.coat.name,
        born: k.born,
        motherId: k.motherId,
        fatherId: k.fatherId,
        fate: r ? 'here' : id[0] === 'o' ? 'outside' : g!.how,
      }
    : null;
}
function childrenOf(s: GameState, id: RatId): Kin[] {
  const out: Kin[] = [];
  for (const k of [...Object.keys(s.rats), ...Object.keys(s.gone)]) {
    const r = kin(s, k)!;
    if (r.motherId === id || r.fatherId === id) out.push(r);
  }
  return out.sort((a, b) => a.born - b.born);
}

const FATE = { here: '', died: 'Remembered', rehomed: 'In a new home', outside: 'Not one of yours' } as const;

function Card({ k, me, role }: { k: Kin | null; me?: boolean; role: string }) {
  const s = useApp().getState(),
    nav = useNav();
  if (!k) return <span class="kin none">{role} not recorded</span>;
  const body = (
    <>
      <b title={k.name}>
        <span>{k.name}</span>
        <Icon name={k.sex === 'f' ? 'female' : 'male'} size={15} />
      </b>
      <span>{k.coat}</span>
      <small>{k.fate === 'here' ? ageOf(k, s.time.bio) : FATE[k.fate]}</small>
    </>
  );
  const cls = `kin ${me ? 'me' : ''} ${k.fate}`;
  return k.fate === 'here' && !me ? (
    <button class={cls} onClick={() => nav.go({ app: 'rats', id: k.id })}>
      {body}
    </button>
  ) : (
    <span class={cls}>{body}</span>
  );
}

/** One rat with its parents nested to the right; the connecting lines are drawn by CSS on the nesting itself. */
function Branch({ id, depth, role, me }: { id: RatId | null; depth: number; role: string; me?: boolean }) {
  const s = useApp().getState(),
    k = kin(s, id);
  const up = depth > 0 && k && (kin(s, k.motherId) || kin(s, k.fatherId));
  return (
    <div class="branch">
      <Card k={k} role={role} me={me ?? false} />
      {up && (
        <div class="ups">
          <Branch id={k.motherId} depth={depth - 1} role="Mother" />
          <Branch id={k.fatherId} depth={depth - 1} role="Father" />
        </div>
      )}
    </div>
  );
}

export function FamilyTree({ id }: { id: RatId }) {
  const s = useApp().getState(),
    me = kin(s, id)!,
    kids = childrenOf(s, id);
  const sibs = me.motherId ? childrenOf(s, me.motherId).filter(k => k.id !== id && k.fatherId === me.fatherId) : [];
  const known = kin(s, me.motherId) || kin(s, me.fatherId);
  return (
    <div class="tree">
      {known ? (
        <div class="scroll-x" tabIndex={0} aria-label="Parents and grandparents">
          <Branch id={id} depth={3} role="" me />
        </div>
      ) : (
        <p class="quiet">{me.name}'s parents are not in your records.</p>
      )}
      {sibs.length > 0 && (
        <>
          <h4>Brothers and sisters</h4>
          <div class="kinrow">
            {sibs.map(k => (
              <Card key={k.id} k={k} role="" />
            ))}
          </div>
        </>
      )}
      {kids.length > 0 && (
        <>
          <h4>Children</h4>
          <div class="kinrow">
            {kids.map(k => (
              <Card key={k.id} k={k} role="" />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
