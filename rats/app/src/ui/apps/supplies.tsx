/** The shop, the cage from above with everything in the cupboard, and the vet. */
import { useState } from 'preact/hooks';
import { DAY, type GameState, type Housing, type ItemKind, type Rat } from '../../core/types';
import {
  BEDDING_STOCK,
  CATALOG,
  VET_CHECKUP,
  VET_NEUTER,
  VET_TREAT,
  type CatalogCategory,
  type CatalogEntry,
  type StockKey,
} from '../../sim/catalog';
import { bottleAdvice, cageLimit, mixed, tooYoung } from '../advice';
import { CagePlan } from '../cagePlan';
import { useApp } from '../ctx';
import { dividerNeeds, fitDivider } from '../divider';
import { artFor, Good, KIND_ART, KIND_NAME } from '../goods';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { Empty, Meter, Portrait } from '../parts';
import { knownIllness } from '../ratFacts';
import { ageDays, ageOf, healthWord, illnessNow, money, plural, sexWord, they, until } from '../text';
import { Tabs, Win } from '../win';
import { AdviceList } from './adopt';

const TABS = [
  { id: 'shop', text: 'Shop' },
  { id: 'cage', text: 'Your cage' },
  { id: 'vet', text: 'Vet' },
] as const;
type Tab = (typeof TABS)[number]['id'];
const SECTIONS: readonly { id: CatalogCategory; title: string }[] = [
  { id: 'food', title: 'Food and water' },
  { id: 'bedding', title: 'Bedding' },
  { id: 'toys', title: 'Furniture and toys' },
  { id: 'training', title: 'Training' },
  { id: 'housing', title: 'Housing' },
];

export function Supplies() {
  const nav = useNav(),
    page = (nav.at?.page as Tab | undefined) ?? 'shop';
  return (
    <Win title="Supplies" page={page} tools={<Tabs at={page} tabs={TABS} onPick={t => nav.go({ app: 'supplies', page: t })} />}>
      {page === 'cage' ? <Cage /> : page === 'vet' ? <Vet /> : <Shop />}
    </Win>
  );
}

/** What is already in the cupboard of this, in the words you would use. */
function owned(e: CatalogEntry, s: GameState): string {
  const k = Object.keys(e.gives)[0] as StockKey | undefined;
  if (!k) return '';
  const n = s.economy.stock[k] ?? 0;
  if (!n) return '';
  if (k === 'food') return n >= 1000 ? `${(n / 1000).toFixed(1)} kg at home` : `${Math.round(n)} g at home`;
  if (k.startsWith('bedding')) return `${plural(n, 'cage-load')} at home`;
  return `${n} in the cupboard`;
}

function Shop() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState();
  return (
    <div class="shop">
      {SECTIONS.map(sec => (
        <section key={sec.id}>
          <h3>{sec.title}</h3>
          <ul>
            {CATALOG.filter(e => e.category === sec.id).map(e => {
              const have = owned(e, s),
                fitted = e.sku === 'cage-tall' && s.housing.cage === 'tall',
                poor = s.economy.money < e.price;
              const kind = Object.keys(e.gives)[0] as ItemKind | undefined,
                canPlace = have && kind && kind in KIND_ART && kind !== 'treat' && !kind.startsWith('maze');
              return (
                <li key={e.sku}>
                  <span class="art">
                    <Good id={artFor(e.gives)} />
                  </span>
                  <div>
                    <b>{e.name}</b>
                    <p>{e.about}</p>
                    {have && (
                      <p class="have">
                        {have}
                        {canPlace && (
                          <button class="link" onClick={() => nav.go({ app: 'supplies', page: 'cage', id: kind })}>
                            Put in the cage
                          </button>
                        )}
                        {kind === 'mazeWall' && (
                          <button class="link" onClick={() => nav.go({ app: 'training', page: 'maze' })}>
                            Build a maze
                          </button>
                        )}
                      </p>
                    )}
                  </div>
                  {fitted ? (
                    <span class="have">Fitted</span>
                  ) : (
                    <button
                      class="btn small"
                      disabled={poor}
                      aria-label={`Buy ${e.name} for ${money(e.price)}`}
                      onClick={() => {
                        if (e.sku === 'cage-tall')
                          app.run(app.commands.upgradeCage(), 'The second storey is fitted. There is room for twelve now.');
                        else app.run(app.commands.buy(e.sku), `In the cupboard now: ${e.name.split(',')[0]!.toLowerCase()}.`);
                      }}
                    >
                      Buy for {money(e.price)}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

const BEDS: readonly { id: Exclude<Housing['bedding'], 'none'>; text: string }[] = [
  { id: 'paper', text: 'Paper' },
  { id: 'hemp', text: 'Hemp' },
  { id: 'aspen', text: 'Aspen' },
];

function Cage() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    h = s.housing,
    stock = s.economy.stock;
  const [placing, setPlacing] = useState<ItemKind | null>((nav.at?.id as ItemKind | undefined) ?? null);
  const cupboard = (Object.keys(KIND_ART) as ItemKind[]).filter(k => (stock[k] ?? 0) > 0 && k !== 'treat' && !k.startsWith('maze'));
  const inIt = Object.values(s.rats).filter(r => r.where === 'cage').length,
    need = h.divider ? null : dividerNeeds(s),
    thirst = bottleAdvice(s),
    open = () => app.run(app.commands.setDivider(false), 'The divider is out.');
  return (
    <div class="cagepage">
      <CagePlan
        placing={placing}
        onPlaced={() => {
          if (placing && (app.getState().economy.stock[placing] ?? 0) > 0) return;
          setPlacing(null);
        }}
        onStop={() => setPlacing(null)}
      />
      <section>
        <h3>In the cupboard</h3>
        {cupboard.length === 0 ? (
          <p class="quiet">
            Everything you own is in use.{' '}
            <button class="link" onClick={() => nav.go({ app: 'supplies' })}>
              Go to the shop
            </button>
          </p>
        ) : (
          <ul class="cupboard">
            {cupboard.map(k => (
              <li key={k}>
                <button aria-pressed={placing === k} onClick={() => setPlacing(placing === k ? null : k)}>
                  <Good id={KIND_ART[k]} size={40} />
                  <span>{KIND_NAME[k]}</span>
                  {stock[k]! > 1 && <small>{stock[k]}</small>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section class="keep">
        <h3>Housekeeping</h3>
        <div class="line">
          <span class="ll">
            Bedding
            {h.bedding === 'none'
              ? ': none, bare tray'
              : h.beddingClean > 0.7
                ? ' is fresh'
                : h.beddingClean > 0.35
                  ? ' is getting used'
                  : ' needs changing'}
          </span>
          <Meter v={h.beddingClean} tone={h.beddingClean < 0.35 ? 'warn' : 'good'} label="Bedding freshness" />
        </div>
        <button class="btn" onClick={() => app.run(app.commands.cleanCage(), 'The cage is clean.')}>
          <Icon name="broom" size={20} />
          Clean the cage
        </button>
        <div class="choose" role="group" aria-label="Bedding">
          {BEDS.map(b => (
            <button
              key={b.id}
              aria-pressed={h.bedding === b.id}
              onClick={() => app.run(app.commands.setBedding(b.id), `${b.text} bedding is in.`)}
            >
              <b>{b.text}</b>
              <small>{h.bedding === b.id ? 'In the cage' : plural(stock[BEDDING_STOCK[b.id]] ?? 0, 'load')}</small>
            </button>
          ))}
        </div>
        <button
          class="check wide"
          role="switch"
          aria-checked={h.divider}
          onClick={() =>
            !h.divider
              ? app.run(fitDivider(app), 'The divider is in. Females one side, males the other.')
              : mixed(s)
                ? app.ask({
                    title: 'Take the divider out?',
                    body: `Females and males would live together and have pups within weeks, often ten at a time. ${tooYoung(Object.values(s.rats), s.time.bio)}`,
                    yes: 'Take it out',
                    no: 'Leave it in',
                    danger: true,
                    onYes: open,
                  })
                : open()
          }
        >
          <i>{h.divider && <Icon name="check" size={16} />}</i>
          <span>
            {need ? `Divider, ${money(need.price)}` : 'Divider'}
            <small>
              Splits the cage so females and males live apart.{need && ` Comes with ${need.text}, so that both sides have their own.`}
            </small>
          </span>
        </button>
        {thirst && <AdviceList list={[thirst]} />}
        <p class="quiet">
          {plural(inIt, 'rat')} in a {h.cage === 'tall' ? 'two-storey cage' : 'single-storey cage'}, which suits up to {cageLimit(s)}.
        </p>
      </section>
    </div>
  );
}

function Vet() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    now = s.time.bio,
    rats = Object.values(s.rats).sort((a, b) => Number(!!knownIllness(b)) - Number(!!knownIllness(a)) || a.health - b.health);
  const rat = (nav.at?.id && s.rats[nav.at.id]) || null;
  if (!rats.length)
    return (
      <Empty title="No patients">
        <p>The vet sees small animals every day. Come back when somebody lives here.</p>
      </Empty>
    );
  const see = (r: Rat, what: 'checkup' | 'treat' | 'neuter', done?: string) => app.run(app.commands.vet(r.id, what), done);
  const list = rat ? [rat] : rats;
  return (
    <div class="vet">
      {rat && rats.length > 1 && (
        <button class="btn quiet" onClick={() => nav.go({ app: 'supplies', page: 'vet' })}>
          Show all {rats.length} rats
        </button>
      )}
      <ul>
        {list.map(r => {
          const ill = knownIllness(r),
            tooYoung = ageDays(r, now) < 90;
          return (
            <li key={r.id}>
              <Portrait of={r.id} size={64} />
              <div class="who">
                <b>{r.name}</b>
                <span>
                  {sexWord(r.sex)}
                  {r.neutered ? ', neutered' : ''}, {ageOf(r, now)}
                </span>
                <span class={ill && !ill.treated ? 'warn' : 'quiet'}>{ill ? illnessNow(ill) : healthWord(r.health)}</span>
              </div>
              <div class="acts">
                <button class="btn small" onClick={() => see(r, 'checkup')}>
                  Check-up {money(VET_CHECKUP)}
                </button>
                {ill && !ill.treated && (
                  <button class="btn small main" onClick={() => see(r, 'treat')}>
                    Treat {money(VET_TREAT[ill.kind])}
                  </button>
                )}
                {!r.neutered && (
                  <button
                    class="btn small"
                    disabled={tooYoung || !!r.pregnancy}
                    title={tooYoung ? `Possible ${until(r.born + 90 * DAY, now)}` : undefined}
                    onClick={() =>
                      app.ask({
                        title: `Neuter ${r.name}?`,
                        body:
                          `${r.sex === 'f' ? 'Spaying' : 'Neutering'} costs ${money(VET_NEUTER)}. ` +
                          `${r.name} will rest for a few days, and ${they(r.sex)} can never have pups.`,
                        yes: 'Book it',
                        onYes: () => see(r, 'neuter', `${r.name} is home from the vet and resting.`),
                      })
                    }
                  >
                    {r.sex === 'f' ? 'Spay' : 'Neuter'} {money(VET_NEUTER)}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      <p class="quiet">Signs worth a visit: reddish nose or eyes, clicking breath, scratching, weight loss, a rat that keeps to itself.</p>
    </div>
  );
}
