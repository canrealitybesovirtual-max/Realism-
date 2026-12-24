/** Breeder and rescue listings, and one page per rat with honest housing advice. */
import { useState } from 'preact/hooks';
import type { Listing } from '../../core/types';
import { groupAdvice, tooYoung, type Advice } from '../advice';
import { stageOf } from '../../sim/lifecycle';
import { useApp } from '../ctx';
import { dividerNeeds, fitDivider, needText } from '../divider';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { Empty, Fact, Meter, Portrait } from '../parts';
import { ageDays, ageOf, grams, healthWord, listWords, money, sexWord, STAGE_WORD, temperament, their, them, TRAITS, until } from '../text';
import { Win } from '../win';

type From = 'all' | Listing['from'];
type SexPick = 'all' | 'f' | 'm';
type Age = 'all' | 'young' | 'adult';
type Sort = 'new' | 'price' | 'age';

export function AdviceList({ list }: { list: readonly Advice[] }) {
  return (
    <ul class="advice">
      {list.map(a => (
        <li key={a.text} class={a.tone}>
          <Icon name={a.tone === 'warn' ? 'warn' : a.tone === 'good' ? 'check' : 'leaf'} size={19} />
          <p>{a.text}</p>
        </li>
      ))}
    </ul>
  );
}

export function Adopt() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    e = s.economy,
    now = s.time.bio;
  const [from, setFrom] = useState<From>('all'),
    [sex, setSex] = useState<SexPick>('all'),
    [age, setAge] = useState<Age>('all'),
    [pairs, setPairs] = useState(false),
    /** on a narrow screen the filters wait behind a button */ [sift, setSift] = useState(false),
    [sort, setSort] = useState<Sort>('new');
  const open = nav.at?.id ? e.listings.find(l => l.id === nav.at!.id) : null;
  if (open) return <Detail l={open} />;
  const list = e.listings.filter(
    l =>
      (from === 'all' || l.from === from) &&
      (sex === 'all' || l.rat.sex === sex) &&
      (!pairs || l.bondedWith) &&
      (age === 'all' || ageDays(l.rat, now) < 84 === (age === 'young')),
  );
  if (sort === 'price') list.sort((a, b) => a.price - b.price);
  if (sort === 'age') list.sort((a, b) => b.rat.born - a.rat.born);
  const picked = [from !== 'all', sex !== 'all', age !== 'all', pairs].filter(Boolean).length;
  const clear = () => {
    setFrom('all');
    setSex('all');
    setAge('all');
    setPairs(false);
  };
  return (
    <Win
      title="Adopt"
      page="list"
      tools={e.listings.length > 0 && <span class="quiet hide-s">New listings {until(e.listingsUntil, now)}</span>}
    >
      {e.listings.length > 0 && (
        <div class={`filters ${sift ? 'open' : ''}`}>
          <button class="btn small sift" aria-expanded={sift} onClick={() => setSift(!sift)}>
            {picked ? `Filters, ${picked} on` : 'Filters'}
          </button>
          <button class="check" role="checkbox" aria-checked={pairs} onClick={() => setPairs(!pairs)}>
            <i>{pairs && <Icon name="check" size={16} />}</i>Bonded pairs
          </button>
          <select class="field" aria-label="From" value={from} onChange={ev => setFrom(ev.currentTarget.value as From)}>
            <option value="all">From anywhere</option>
            <option value="breeder">Breeders</option>
            <option value="rescue">Rescues</option>
          </select>
          <select class="field" aria-label="Sex" value={sex} onChange={ev => setSex(ev.currentTarget.value as SexPick)}>
            <option value="all">Any sex</option>
            <option value="f">Females</option>
            <option value="m">Males</option>
          </select>
          <select class="field" aria-label="Age" value={age} onChange={ev => setAge(ev.currentTarget.value as Age)}>
            <option value="all">Any age</option>
            <option value="young">Under 12 weeks</option>
            <option value="adult">Older</option>
          </select>
          <select class="field" aria-label="Order" value={sort} onChange={ev => setSort(ev.currentTarget.value as Sort)}>
            <option value="new">Newest first</option>
            <option value="price">Lowest price first</option>
            <option value="age">Youngest first</option>
          </select>
        </div>
      )}
      {list.length === 0 &&
        (e.listings.length ? (
          <Empty title="No rat matches that">
            <p>Try fewer filters.</p>
            <button class="btn" onClick={clear}>
              Show everyone
            </button>
          </Empty>
        ) : (
          <Empty title="Everyone has found a home">
            <p>New listings appear {until(e.listingsUntil, now)}.</p>
          </Empty>
        ))}
      <ul class="listings">
        {list.map(l => (
          <li key={l.id}>
            <button onClick={() => nav.go({ app: 'adopt', id: l.id })}>
              <Portrait of={l.rat} size="100%" px={240} />
              <span class="lh">
                <b>{l.rat.name}</b>
                <b>{money(l.price)}</b>
              </span>
              <span>
                {sexWord(l.rat.sex)}, {ageOf(l.rat, now)}
              </span>
              <span class="quiet">{l.rat.coat.name}</span>
              <span class="quiet">
                {l.from === 'rescue' ? 'Rescue' : 'Breeder'}
                {l.bondedWith ? ', bonded pair' : ''}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </Win>
  );
}

function Detail({ l }: { l: Listing }) {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    now = s.time.bio,
    r = l.rat;
  const mate = l.bondedWith ? (s.economy.listings.find(o => o.id === l.bondedWith || o.rat.id === l.bondedWith) ?? null) : null;
  const poor = s.economy.money < l.price,
    both = mate ? l.price + mate.price : 0;
  const bring = (list: Listing[]) => {
    for (const x of list) if (!app.run(app.commands.adopt(x.id))) return;
    app.toast(
      list.length > 1
        ? `${listWords(list.map(x => x.rat.name))} are home. Let them settle in.`
        : `${r.name} is home. Let ${them(r.sex)} settle in.`,
    );
    nav.go({ app: 'rats', id: r.id });
  };
  const mixing = (list: Listing[]) =>
      groupAdvice(
        s,
        list.map(x => x.rat),
      ).find(a => a.mix),
    advice = groupAdvice(s, mate ? [r, mate.rat] : [r]),
    mix = mixing([l]) ?? (mate ? mixing([l, mate]) : undefined);
  /** Who would sit alone behind the divider. */
  const lonely = (list: Listing[]): string => {
    const all = [...Object.values(s.rats), ...list.map(x => x.rat)],
      bucks = all.filter(x => x.sex === 'm' && !x.neutered),
      rest = all.filter(x => !bucks.includes(x)),
      one = bucks.length === 1 ? bucks[0]! : rest.length === 1 ? rest[0]! : null;
    return one
      ? `${one.name} would be alone on ${their(one.sex)} side, which is fine for a few weeks, until company comes.`
      : 'Both sides have company.';
  };
  /** Females and males under one roof: said once, at the moment it is decided, with the way out beside it. */
  const adopt = (list: Listing[]) => {
    if (!mixing(list)) {
      bring(list);
      return;
    }
    const need = dividerNeeds(s),
      young = tooYoung([...Object.values(s.rats), ...list.map(x => x.rat)], now),
      cost = list.reduce((n, x) => n + x.price, 0);
    app.ask({
      title: 'Females and males together?',
      body: `Left together they will have pups within weeks, often ten at a time. ${young && `${young} `}The divider splits the cage in two halves. ${lonely(list)}${
        need ? ` It needs ${needText(need)}.` : ''
      }`,
      yes: need ? `Fit the divider for ${money(need.price)}` : 'Fit the divider',
      no: 'Cancel',
      onYes: () => {
        // First the divider. Without it nobody comes, and we say what is in the way.
        const no = fitDivider(app, cost);
        if (no) app.toast(no);
        else bring(list);
      },
      other: { text: 'Let them live together', act: () => bring(list) },
    });
  };
  return (
    <Win title={r.name} back={() => nav.go({ app: 'adopt' })} page={l.id}>
      <div class="detail">
        <div class="side">
          <Portrait of={r} size="100%" px={420} alt={`${r.name}, ${r.coat.name}`} />
          <div class="buy">
            {mate && (
              <button class="btn main" disabled={s.economy.money < both} onClick={() => adopt([l, mate])}>
                Adopt both for {money(both)}
              </button>
            )}
            <button class={`btn ${mate ? '' : 'main'}`} disabled={poor} onClick={() => adopt([l])}>
              Adopt {mate ? `only ${r.name}` : r.name} for {money(l.price)}
            </button>
            {mix && <AdviceList list={[mix]} />}
            {poor && (
              <p class="quiet">
                You have {money(s.economy.money)}. The next allowance comes {until(s.economy.nextAllowance, now)}.
              </p>
            )}
          </div>
        </div>
        <div class="main-col">
          <p class="lede">{l.note}</p>
          <dl class="facts">
            <Fact label="Sex">
              {sexWord(r.sex)}
              {r.neutered && ', neutered'}
            </Fact>
            <Fact label="Age">
              {ageOf(r, now)} ({STAGE_WORD[stageOf(r, now)].toLowerCase()})
            </Fact>
            <Fact label="Coat">{r.coat.name}</Fact>
            <Fact label="Weight">{grams(r.weight, s.settings.units)}</Fact>
            <Fact label="Health">{healthWord(r.health)}</Fact>
            <Fact label={l.from === 'rescue' ? 'Rescue' : 'Breeder'}>{l.seller}</Fact>
          </dl>
          {mate && (
            <button class="mate" onClick={() => nav.go({ app: 'adopt', id: mate.id })}>
              <Portrait of={mate.rat} size={56} />
              <span>
                <b>Bonded with {mate.rat.name}</b>They have always lived together and are best not parted.
              </span>
              <Icon name="next" size={18} />
            </button>
          )}
          <h3>Temperament</h3>
          <p>{temperament(r.personality)}.</p>
          <ul class="traits">
            {TRAITS.map(t => (
              <li key={t.id}>
                <span>{t.low}</span>
                <span>{t.high}</span>
                <span
                  class="slide"
                  role="meter"
                  aria-label={`${t.low} to ${t.high}`}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(r.personality[t.id] * 100)}
                >
                  <i style={{ left: `${r.personality[t.id] * 100}%` }} />
                </span>
              </li>
            ))}
          </ul>
          <h3>Trust in people</h3>
          <div class="line">
            <span class="ll">
              {r.trust < 0.15 ? 'Not used to hands yet' : r.trust < 0.4 ? 'Has been handled a little' : 'Handled every day'}
            </span>
            <Meter v={r.trust} tone="accent" label="Trust in people" />
          </div>
          <h3>Before you say yes</h3>
          <AdviceList list={advice.filter(a => !a.mix)} />
        </div>
      </div>
    </Win>
  );
}
