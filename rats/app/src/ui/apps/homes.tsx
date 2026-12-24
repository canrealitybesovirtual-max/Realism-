/** People asking for a rat, the monthly show, and where the money came from and went. */
import { useState } from 'preact/hooks';
import { DAY, type GameState, type HomeRequest, type Rat, type TxKind } from '../../core/types';
import { ALLOWANCE, SHOW_FIELD, SHOW_PRIZES, judge, showBar } from '../../sim/economy';
import { CAUSES, GIFTS, given, saving } from '../../sim/giving';
import { useApp } from '../ctx';
import { useNav } from '../nav';
import { Empty, Meter, Portrait } from '../parts';
import { ageDays, dayNumber, listWords, money, plural, signed, span, their, them, TRICK_LABEL, until } from '../text';
import { Tabs, Win } from '../win';

const TABS = [
  { id: 'homes', text: 'New homes' },
  { id: 'shows', text: 'Shows' },
  { id: 'money', text: 'Money' },
  { id: 'rescue', text: 'Rescue' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function Homes() {
  const nav = useNav(),
    page = (nav.at?.page as Tab | undefined) ?? 'homes';
  return (
    <Win title="Homes and shows" page={page} tools={<Tabs at={page} tabs={TABS} onPick={t => nav.go({ app: 'homes', page: t })} />}>
      {page === 'rescue' ? <Rescue /> : page === 'money' ? <Money /> : page === 'shows' ? <Shows /> : <Requests />}
    </Win>
  );
}

function wanted(w: HomeRequest['wants']): string[] {
  const out: string[] = [];
  if (w.pairs) out.push('Two friends together');
  if (w.sex) out.push(w.sex === 'f' ? 'Female' : 'Male');
  out.push(`Up to ${span(w.maxAgeDays * DAY)} old`);
  if (w.minTrust > 0) out.push(w.minTrust > 0.55 ? 'Loves being handled' : w.minTrust > 0.3 ? 'Easy with people' : 'Used to people');
  if (w.trick) out.push(`Knows: ${TRICK_LABEL[w.trick].toLowerCase()}`);
  return out;
}
/** What the home asks for that you can see at a glance. The home itself has the last word. */
const suits = (r: Rat, w: HomeRequest['wants'], now: number) =>
  (!w.sex || r.sex === w.sex) &&
  ageDays(r, now) <= w.maxAgeDays &&
  ageDays(r, now) >= 42 &&
  r.trust >= w.minTrust &&
  (!w.trick || (r.skills[w.trick]?.level ?? 0) >= 0.65) &&
  !r.pregnancy;

function Request({ q, s }: { q: HomeRequest; s: GameState }) {
  const app = useApp(),
    nav = useNav(),
    now = s.time.bio,
    all = Object.values(s.rats)
      .filter(r => suits(r, q.wants, now))
      .sort((a, b) => b.trust - a.trust);
  const [id, setId] = useState(nav.at?.id ?? ''),
    rat = all.find(r => r.id === id) ?? all[0];
  const missed =
    rat && Object.values(rat.bonds).some(b => b.affinity > 0.4) ? `, and ${their(rat.sex)} friends here will miss ${them(rat.sex)}` : '';
  const send = () =>
    app.ask({
      title: `Let ${rat!.name} move to ${q.home}?`,
      body:
        `${rat!.name} will leave for good${q.wants.pairs ? `, with the friend closest to ${them(rat!.sex)}` : ''}${missed}. ` +
        'Read what they wrote once more. Does it sound like a good life for a rat?',
      yes: `Say yes for ${rat!.name}`,
      no: 'Keep thinking',
      onYes: () => {
        app.run(app.commands.rehome(rat!.id, q.id));
      },
    });
  return (
    <li class="request">
      <h3>{q.home}</h3>
      <p>{q.about}</p>
      <div class="wants">
        {wanted(q.wants).map(w => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <p class="quiet">
        They will pay {money(q.pays)} toward costs, and hope to hear {until(q.until, now).replace('in', 'within')}.
      </p>
      {rat ? (
        <div class="row">
          <select class="field" aria-label={`Rat for ${q.home}`} value={rat.id} onChange={e => setId(e.currentTarget.value)}>
            {all.map(r => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
          <button class="btn" aria-label={`Offer ${rat.name} to ${q.home}`} onClick={send}>
            Offer
          </button>
        </div>
      ) : (
        <p class="quiet">Nobody here is what they are looking for right now.</p>
      )}
    </li>
  );
}

function Requests() {
  const s = useApp().getState(),
    list = s.economy.requests;
  if (!list.length)
    return (
      <Empty title="Nobody is asking at the moment">
        <p>People write every week or two. Rats who trust people, and a good name as a keeper, bring more letters.</p>
      </Empty>
    );
  return (
    <>
      <p class="lede" style={{ marginBottom: '22px' }}>
        Read each letter closely. Some of these homes are lovely, and some are not. You decide.
      </p>
      <ul class="requests">
        {list.map(q => (
          <Request key={q.id} q={q} s={s} />
        ))}
      </ul>
    </>
  );
}

/** What a friend in the club would say about a rat's chances. */
function chances(j: ReturnType<typeof judge>): string {
  if (j.total > 0.8) return 'A real chance of a ribbon';
  if (j.total > 0.68) return 'Could do well';
  if (j.handling < 0.55) return 'More gentle handling would help';
  return j.condition < 0.7 ? 'Not in best condition' : 'A sound pet rat';
}

function Shows() {
  const app = useApp(),
    s = app.getState(),
    now = s.time.bio,
    sh = s.economy.shows,
    all = Object.values(s.rats),
    young = all.filter(r => ageDays(r, now) < SHOW_DAY),
    rats = all.filter(r => !young.includes(r)).map(r => ({ r, why: showBar(r, now), j: judge(r, now) }));
  if (!all.length)
    return (
      <Empty title="Nobody to show yet">
        <p>Every four weeks the rat club holds a friendly show.</p>
      </Empty>
    );
  rats.sort((a, b) => Number(!!a.why) - Number(!!b.why) || b.j.total - a.j.total);
  return (
    <div class="shows">
      <p class="lede">
        The next club show is {until(sh.nextBio, now)}. Judges look at condition, calm handling and looks. {SHOW_FIELD} rats take part, and
        the first three win {listWords(SHOW_PRIZES.map(money))}.
      </p>
      {rats.length > 0 && (
        <ul>
          {rats.map(({ r, why, j }) => (
            <li key={r.id}>
              <Portrait of={r.id} size={58} />
              <div class="who">
                <b>{r.name}</b>
                <span class="quiet">{why ?? chances(j)}</span>
              </div>
              {!why && (
                <span class="chance">
                  <Meter v={j.total} tone="accent" label="How the judges may see it" />
                </span>
              )}
              {sh.entered.includes(r.id) ? (
                <span class="have">Entered</span>
              ) : (
                !why && (
                  <button
                    class="btn small"
                    aria-label={`Enter ${r.name}`}
                    onClick={() => app.run(app.commands.enterShow(r.id), `${r.name} is entered for the show.`)}
                  >
                    Enter
                  </button>
                )
              )}
            </li>
          ))}
        </ul>
      )}
      {young.length > 0 && (
        <p class="quiet">
          {young.length > 3 ? `${plural(young.length, 'young one')}` : listWords(young.map(r => r.name))} can be shown from eight weeks of
          age.
        </p>
      )}
    </div>
  );
}
/** Something to save up for when the rats have all they need: whatever the rescue is short of just now. */
function Rescue() {
  const app = useApp(),
    s = app.getState(),
    now = s.time.bio,
    { cause, had, done } = saving(given(s)),
    { nextBio } = s.economy.visits;
  return (
    <div class="rescue">
      <p class="lede">
        Your first two came from Ruth's rescue. When there is something left at the end of the month, she knows what to do with it.
      </p>
      <section>
        <h3>{cause.name}</h3>
        <p>{cause.about}</p>
        <div class="line">
          <span class="ll">
            {money(had)} of {money(cause.goal)}
          </span>
          <Meter v={had / cause.goal} tone="good" label={`Saved for: ${cause.name}`} />
        </div>
        <div class="row">
          {GIFTS.map(n => (
            <button
              key={n}
              class="btn"
              disabled={s.economy.money < n}
              onClick={() => app.run(app.commands.give(n), `${money(n)} is on its way to the rescue. Thank you.`)}
            >
              Give {money(n)}
            </button>
          ))}
        </div>
        <p class="quiet">You have {money(s.economy.money)}.</p>
      </section>
      {done > 0 && (
        <section>
          <h3>Thanks to you</h3>
          <p>{listWords([...new Set(CAUSES.slice(0, done).map((c, i) => (i ? c.name.charAt(0).toLowerCase() + c.name.slice(1) : c.name)))])}.</p>
        </section>
      )}
      {nextBio > now && Object.keys(s.rats).length > 0 && <p class="quiet">Ruth comes by {until(nextBio, now)} to see how everyone is.</p>}
    </div>
  );
}

/** Before this age nobody is shown; `showBar` has the last word. */
const SHOW_DAY = 56;

const KIND: Record<TxKind, string> = {
  allowance: 'Allowance',
  adopt: 'Adoption',
  supplies: 'Supplies',
  vet: 'Vet',
  rehome: 'New homes',
  show: 'Shows',
  training: 'Training',
  gift: 'Rescue',
};
function Money() {
  const s = useApp().getState(),
    e = s.economy,
    now = s.time.bio,
    month = e.ledger.filter(t => now - t.bio < 30 * DAY);
  const sum = (f: (n: number) => boolean) => month.reduce((n, t) => n + (f(t.amount) ? t.amount : 0), 0);
  return (
    <>
      <div class="purseline">
        <div class="sum">
          <b>{money(e.money)}</b>
          <span>to spend</span>
        </div>
        <div class="sum s">
          <b>{signed(sum(n => n > 0))}</b>
          <span>in, last 30 days</span>
        </div>
        <div class="sum s">
          <b>{money(sum(n => n < 0))}</b>
          <span>out, last 30 days</span>
        </div>
        <div class="sum s">
          <b>{money(ALLOWANCE)} a week</b>
          <span>next allowance {until(e.nextAllowance, now)}</span>
        </div>
      </div>
      {e.ledger.length === 0 ? (
        <p class="quiet">Nothing bought or earned yet.</p>
      ) : (
        <table class="ledger">
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col">What</th>
              <th scope="col" class="hide-s">
                Kind
              </th>
              <th scope="col">Amount</th>
            </tr>
          </thead>
          <tbody>
            {e.ledger
              .slice(-60)
              .reverse()
              .map((t, i) => (
                <tr key={e.ledger.length - i}>
                  <td>{dayNumber(t.bio)}</td>
                  <td>{t.label}</td>
                  <td class="hide-s quiet">{KIND[t.kind]}</td>
                  <td class={t.amount > 0 ? 'in' : ''}>{signed(t.amount)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
    </>
  );
}
