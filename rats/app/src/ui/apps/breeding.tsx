/** Plan a pair with honest advice, follow a pregnancy, and see each litter through to independence. */
import { useMemo } from 'preact/hooks';
import { DAY, type Rat } from '../../core/types';
import { expectedLitter } from '../../sim/breeding';
import { ageDays, SEPARATE_DAY } from '../../sim/lifecycle';
import { tooYoung } from '../advice';
import { useApp } from '../ctx';
import { fitDivider, fitText } from '../divider';
import { litterMixed, littersOf, MILESTONES, type Litter } from '../events';
import { forecast, type Outcome } from '../forecast';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { Empty, Portrait } from '../parts';
import { ageOf, cap, grams, listWords, nameOf, pct, plural, span, until } from '../text';
import { Tabs, Win } from '../win';
import { AdviceList } from './adopt';

const TABS = [
  { id: 'plan', text: 'Plan a pair' },
  { id: 'young', text: 'Mothers and pups' },
] as const;

export function Breeding() {
  const nav = useNav(),
    page = nav.at?.page === 'young' ? 'young' : 'plan';
  return (
    <Win title="Breeding" page={page} tools={<Tabs at={page} tabs={TABS} onPick={t => nav.go({ app: 'breeding', page: t })} />}>
      {page === 'plan' ? <Planner /> : <Young />}
    </Win>
  );
}

const grown = (r: Rat, now: number) => !r.neutered && ageDays(r, now) >= 60;

function Choice({ label, list, value, onPick }: { label: string; list: readonly Rat[]; value: Rat; onPick(id: string): void }) {
  const s = useApp().getState();
  return (
    <div class="parent">
      <Portrait of={value.id} size={84} />
      <label>
        <span>{label}</span>
        <select class="field" value={value.id} onChange={e => onPick(e.currentTarget.value)}>
          {list.map(r => (
            <option key={r.id} value={r.id}>
              {r.name}, {ageOf(r, s.time.bio)}
            </option>
          ))}
        </select>
      </label>
      <p class="quiet">{value.coat.name}</p>
    </div>
  );
}

function Odds({ title, list }: { title: string; list: readonly Outcome[] }) {
  const shown = list.length > 7 ? list.slice(0, 6) : list,
    rest = list.slice(shown.length).reduce((n, o) => n + o.p, 0);
  return (
    <div class="odds">
      <h4>{title}</h4>
      <ul>
        {shown.map(o => (
          <li key={o.name}>
            <span class="oname">
              {o.swatch && <i class="sw" style={{ background: o.swatch }} />}
              {cap(o.name)}
            </span>
            <span class="ob">
              <i style={{ width: `${o.p * 100}%` }} />
            </span>
            <span class="op">{o.p < 0.01 ? 'under 1%' : pct(o.p)}</span>
          </li>
        ))}
        {rest > 0 && (
          <li>
            <span class="oname">{plural(list.length - shown.length, 'rarer colour')}</span>
            <span class="ob">
              <i style={{ width: `${rest * 100}%` }} />
            </span>
            <span class="op">{pct(rest)}</span>
          </li>
        )}
      </ul>
    </div>
  );
}

function Planner() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    now = s.time.bio,
    rats = Object.values(s.rats).filter(r => grown(r, now));
  const does = rats.filter(r => r.sex === 'f' && !r.pregnancy),
    bucks = rats.filter(r => r.sex === 'm');
  const [mid, fid] = (nav.at?.id ?? '').split('+');
  const m = does.find(r => r.id === mid) ?? does[0],
    f = bucks.find(r => r.id === fid) ?? bucks[0];
  const odds = useMemo(() => (m && f ? forecast(m, f) : null), [m?.id, f?.id]);
  if (!m || !f || !odds) {
    const missing = !m && !f ? 'a female and a male' : !m ? 'a female' : 'a male';
    return (
      <Empty title={`You need ${missing} to plan a litter`}>
        <p>Both must be grown and not neutered. Many keepers never breed at all, and that is a fine choice too.</p>
        <button class="btn" onClick={() => nav.go({ app: 'adopt' })}>
          Look at adoptions
        </button>
      </Empty>
    );
  }
  const e = expectedLitter(m, f, s),
    sound = e.advice.length === 1 && e.advice[0]!.startsWith('A sound');
  const pick = (a: string, b: string) => nav.go({ app: 'breeding', page: 'plan', id: `${a}+${b}` });
  const apart = s.housing.divider;
  return (
    <div class="planner">
      <div class="pair">
        <Choice label="Mother" list={does} value={m} onPick={id => pick(id, f.id)} />
        <Choice label="Father" list={bucks} value={f} onPick={id => pick(m.id, id)} />
      </div>
      <dl class="facts">
        <div class="fact">
          <dt>Pups expected</dt>
          <dd>{e.possible ? `${e.pups.low} to ${e.pups.high}` : 'None'}</dd>
        </div>
        <div class="fact">
          <dt>Pregnancy</dt>
          <dd>21 to 23 days</dd>
        </div>
        <div class="fact">
          <dt>Related</dt>
          <dd>{e.coi < 0.005 ? 'Not that anyone knows' : `${cap(e.related)}, inbreeding ${pct(e.coi)}`}</dd>
        </div>
        <div class="fact">
          <dt>Grown size</dt>
          <dd>
            Girls about {grams(e.size.f / 1000, s.settings.units)}, boys {grams(e.size.m / 1000, s.settings.units)}
          </dd>
        </div>
      </dl>
      <section>
        <h3>Advice</h3>
        <AdviceList list={e.advice.map(text => ({ tone: sound ? 'good' : 'warn', text }))} />
      </section>
      <section>
        <h3>Living together</h3>
        {e.possible ? (
          <p>
            {apart
              ? `The divider keeps ${m.name} and ${f.name} apart. Take it out and nature decides: a female is ready for one night every four or five days.`
              : `${m.name} and ${f.name} already share the cage. Nature decides when: a female is ready for one night every four or five days.`}
          </p>
        ) : (
          <p>{apart ? 'The divider keeps the females and the males apart.' : 'Females and males share the cage at the moment.'}</p>
        )}
        <button
          class="btn"
          onClick={() => {
            const go = () =>
              apart
                ? app.run(app.commands.setDivider(false), 'The divider is out. They can meet.')
                : app.run(fitDivider(app), 'The divider is in.');
            if (apart && !sound)
              app.ask({
                title: 'Let them meet anyway?',
                body: `There are warnings about this pair. Every female and male in the cage will be together, not only these two. ${tooYoung(does, s.time.bio)}`,
                yes: 'Take the divider out',
                onYes: go,
              });
            else go();
          }}
        >
          {apart ? 'Take the divider out' : fitText(s)}
        </button>
      </section>
      <section class="wide">
        <h3>What the pups could look like</h3>
        <div class="oddsgrid">
          <Odds title="Colour" list={odds.colour} />
          <div>
            <Odds title="Markings" list={odds.marking} />
            <Odds title="Coat" list={odds.coat} />
            <Odds title="Ears" list={odds.ears} />
          </div>
        </div>
      </section>
    </div>
  );
}

/** A horizontal calendar: marks along the way, filled up to today. */
function Track({ from, to, now, marks }: { from: number; to: number; now: number; marks: readonly { at: number; text: string }[] }) {
  const p = Math.min(1, Math.max(0, (now - from) / (to - from)));
  return (
    <div class="track">
      <div class="tl">
        <i style={{ width: `${p * 100}%` }} />
        {marks.map(k => (
          <b key={k.text} class={k.at <= now ? 'past' : ''} style={{ left: `${((k.at - from) / (to - from)) * 100}%` }} />
        ))}
      </div>
      <ul>
        {marks.map(k => (
          <li
            key={k.text}
            class={`${k.at <= now ? 'past' : ''} ${k.at >= to - 0.06 * (to - from) ? 'end' : ''}`}
            style={{ '--x': `${((k.at - from) / (to - from)) * 100}%` }}
          >
            {k.text}
            <small>{k.at <= now ? 'Done' : until(k.at, now)}</small>
          </li>
        ))}
      </ul>
    </div>
  );
}

function LitterCard({ l }: { l: Litter }) {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    now = s.time.bio,
    age = (now - l.born) / DAY,
    girls = l.pups.filter(p => p.sex === 'f').length,
    boys = l.pups.length - girls;
  const mixed = litterMixed(l),
    due = mixed && age > 28 && !s.housing.divider;
  return (
    <section class="littercard">
      <h3>{l.motherId ? `${nameOf(s, l.motherId)}'s litter` : 'Litter'}</h3>
      <p>
        {plural(l.pups.length, 'pup')}, {span(now - l.born)} old.{' '}
        {age < 5
          ? 'Too young to tell who is who.'
          : cap(listWords([girls ? plural(girls, 'girl') : '', boys ? plural(boys, 'boy') : ''].filter(Boolean)))}
        {age >= 5 ? '.' : ''}
        {l.fatherId ? ` Father ${nameOf(s, l.fatherId)}.` : ''}
      </p>
      <Track from={l.born} to={l.born + 37 * DAY} now={now} marks={MILESTONES.map(k => ({ at: l.born + k.day * DAY, text: k.text }))} />
      {due && (
        <div class="call">
          <Icon name="warn" size={20} />
          <p>{age >= 35 ? 'The boys and girls can have pups of their own now.' : 'The boys and girls must be apart by five weeks.'}</p>
          <button class="btn small" onClick={() => app.run(fitDivider(app), 'The divider is in. Females one side, males the other.')}>
            {fitText(s)}
          </button>
        </div>
      )}
      {age < 7 && <p class="quiet">Leave the nest in peace this week. A quick look when mother is out eating is enough.</p>}
      <ul class="puprow">
        {l.pups.map(p => (
          <li key={p.id}>
            <button onClick={() => nav.go({ app: 'rats', id: p.id })}>
              <Portrait of={p.id} size={64} />
              <span>{p.name}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Young() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    now = s.time.bio;
  const mums = Object.values(s.rats).filter(r => r.pregnancy),
    litters = littersOf(s, 63);
  if (!mums.length && !litters.length)
    return (
      <Empty title="No litters at the moment">
        <p>When a female is expecting, you can follow her here from the first days to the pups' own first homes.</p>
        <button class="btn" onClick={() => nav.go({ app: 'breeding', page: 'plan' })}>
          Plan a pair
        </button>
      </Empty>
    );
  return (
    <div class="young">
      {mums.map(r => {
        const p = r.pregnancy!;
        return (
          <section key={r.id} class="littercard">
            <div class="mum">
              <Portrait of={r.id} size={72} />
              <div>
                <h3>{r.name} is expecting</h3>
                <p>
                  Day {Math.max(1, Math.ceil((now - p.conceived) / DAY))}, due {until(p.due, now)}.{' '}
                  {p.coi > 0.12 ? 'The parents are closely related, so expect a small litter.' : ''}
                </p>
              </div>
            </div>
            <Track
              from={p.conceived}
              to={p.due}
              now={now}
              marks={[
                { at: p.conceived + 13.5 * DAY, text: 'Belly shows' },
                { at: p.due - 4 * DAY, text: 'Builds a nest' },
                { at: p.due, text: 'Birth' },
              ]}
            />
            <AdviceList
              list={[
                { tone: 'plain', text: 'Extra pellets, plenty of nesting paper and a quiet nest box help her most.' },
                ...(s.housing.divider || !Object.values(s.rats).some(x => x.sex === 'm' && !x.neutered && ageDays(x, now) >= SEPARATE_DAY)
                  ? []
                  : [{ tone: 'warn' as const, text: 'She can conceive again within a day of the birth. Put the divider in before then.' }]),
              ]}
            />
          </section>
        );
      })}
      {litters.map(l => (
        <LitterCard key={l.key} l={l} />
      ))}
    </div>
  );
}
