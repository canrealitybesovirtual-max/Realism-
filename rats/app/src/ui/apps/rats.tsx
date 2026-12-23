/** Everyone who lives here, a full page for each, and the ones remembered. */
import { DAY, type GameState, type Memorial, type Rat } from '../../core/types';
import { LineChart } from '../chart';
import { stageOf } from '../../sim/lifecycle';
import { useApp } from '../ctx';
import { Icon } from '../icons';
import { useNav } from '../nav';
import { Empty, Fact, Portrait } from '../parts';
import { FamilyTree } from '../pedigree';
import { HealthLine, isNewborn, knownIllness, NameEdit, PupLines, SkillList, SocialLines, TrustLine, WHERE_WORD } from '../ratFacts';
import { ago, ageDays, ageOf, cap, grams, ILLNESS, illnessNow, sexWord, span, STAGE_WORD, temperament, until } from '../text';
import { Tabs, Win } from '../win';

const TABS = [
  { id: 'home', text: 'At home' },
  { id: 'memory', text: 'Remembered' },
] as const;

export function Rats() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    id = nav.at?.id;
  if (id && s.rats[id]) return <Profile rat={s.rats[id]} />;
  const memory = nav.at?.page === 'memory',
    rats = Object.values(s.rats).sort((a, b) => a.born - b.born);
  return (
    <Win
      title="My rats"
      page={memory ? 'memory' : 'home'}
      tools={
        <Tabs
          at={memory ? 'memory' : 'home'}
          tabs={TABS}
          onPick={t => nav.go(t === 'memory' ? { app: 'rats', page: 'memory' } : { app: 'rats' })}
        />
      }
    >
      {memory ? (
        <Memories s={s} />
      ) : rats.length === 0 ? (
        <Empty title="Nobody lives here yet">
          <p>Two or three rats from the same litter are the easiest start.</p>
          <button class="btn main" onClick={() => nav.go({ app: 'adopt' })}>
            Meet the rats
          </button>
        </Empty>
      ) : (
        <ul class="people">
          {rats.map(r => (
            <li key={r.id}>
              <button onClick={() => nav.go({ app: 'rats', id: r.id })}>
                <Portrait of={r.id} size={68} />
                <span>
                  <b>{r.name}</b>
                  {sexWord(r.sex)}, {ageOf(r, s.time.bio)}
                  <small>{status(r, s)}</small>
                </span>
                <Icon name="next" size={18} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Win>
  );
}

/** The one thing worth knowing about a rat right now. */
function status(r: Rat, s: GameState): string {
  const ill = knownIllness(r);
  if (ill) return ill.treated ? illnessNow(ill) : `${ILLNESS[ill.kind]}, needs a vet`;
  if (r.pregnancy) return `Expecting, due ${until(r.pregnancy.due, s.time.bio)}`;
  if (r.needs.company > 0.8) return 'Lonely';
  return `${STAGE_WORD[stageOf(r, s.time.bio)]}, ${WHERE_WORD[r.where].toLowerCase()}`;
}

function WeightChart({ rat, s }: { rat: Rat; s: GameState }) {
  const u = s.settings.units,
    k = u === 'metric' ? 1 : 1 / 28.3495,
    unit = u === 'metric' ? 'g' : 'oz';
  const pts = rat.weights.map(w => ({ x: (w.bio - rat.born) / DAY, y: w.g * k }));
  const now = { x: ageDays(rat, s.time.bio), y: rat.weight * 1000 * k };
  if (!pts.length || now.x - pts[pts.length - 1]!.x > 0.5) pts.push(now);
  if (pts.length < 2)
    return (
      <p class="quiet">
        {rat.name} weighs {grams(rat.weight, u)}. The curve starts with the second weighing.
      </p>
    );
  const x1 = pts[pts.length - 1]!.x,
    spanD = x1 - pts[0]!.x,
    step = spanD > 500 ? 182.6 : spanD > 200 ? 91.3 : spanD > 80 ? 30.44 : spanD > 21 ? 7 : 2,
    ticks: number[] = [];
  for (let d = Math.ceil(pts[0]!.x / step) * step; d <= x1; d += step) ticks.push(d);
  while (ticks.length > 7) for (let i = ticks.length - 2; i > 0; i -= 2) ticks.splice(i, 1);
  const fx = (d: number) => (step < 7 ? `${Math.round(d)} d` : step < 30 ? `${Math.round(d / 7)} wk` : `${Math.round(d / 30.44)} mo`);
  return (
    <LineChart
      points={pts}
      height={236}
      xTicks={ticks}
      fx={fx}
      fy={y => String(Math.round(y))}
      label={`Weight of ${rat.name} in ${unit === 'g' ? 'grams' : 'ounces'} by age. Now ${grams(rat.weight, u)}.`}
      refLine={{ y: rat.adultWeight * 1000 * k, text: `Expected full weight ${grams(rat.adultWeight, u)}` }}
      tip={i => ({ value: `${pts[i]!.y.toFixed(u === 'metric' ? 0 : 1)} ${unit}`, note: `at ${span(pts[i]!.x * DAY)}` })}
    />
  );
}

function Notes({ rat, s }: { rat: Rat; s: GameState }) {
  const now = s.time.bio,
    lines: string[] = [],
    ill = knownIllness(rat);
  if (ill)
    lines.push(`${ILLNESS[ill.kind]}, first signs ${ago(ill.since, now)}. ${ill.treated ? 'Treatment has begun.' : 'Not treated yet.'}`);
  if (rat.pregnancy) lines.push(`Pregnant for ${span(now - rat.pregnancy.conceived)}, due ${until(rat.pregnancy.due, now)}.`);
  if (rat.neutered) lines.push(rat.sex === 'f' ? 'Spayed.' : 'Neutered.');
  if (rat.lastLitter > -1e11) lines.push(`Last litter ${ago(rat.lastLitter, now)}.`);
  if (rat.coi > 0.03)
    lines.push(
      `Parents were related (inbreeding ${Math.round(rat.coi * 100)}%). ${rat.coi > 0.12 ? 'Best not bred further within the family.' : ''}`,
    );
  if (stageOf(rat, now) === 'senior') lines.push('Old bones. Ramps, low hammocks and soft bedding help.');
  return lines.length ? (
    <ul class="plainlist">
      {lines.map(l => (
        <li key={l}>{l}</li>
      ))}
    </ul>
  ) : (
    <p class="quiet">Nothing to note.</p>
  );
}

function Profile({ rat }: { rat: Rat }) {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    now = s.time.bio,
    newborn = isNewborn(rat, now);
  return (
    <Win title="My rats" back={() => nav.go({ app: 'rats' })} page={rat.id}>
      <div class="profile">
        <div class="hero">
          <Portrait of={rat.id} size={148} px={320} alt={`${rat.name}, ${rat.coat.name}`} />
          <div>
            <NameEdit rat={rat} big />
            <p class="lede">{app.minds().describe(rat.id)}</p>
            <div class="row">
              <button class="btn small" onClick={() => nav.go({ app: 'supplies', page: 'vet', id: rat.id })}>
                <Icon name="vet" size={18} />
                Vet
              </button>
              {!newborn && (
                <button class="btn small" onClick={() => nav.go({ app: 'homes', id: rat.id })}>
                  <Icon name="homes" size={18} />
                  Find a home
                </button>
              )}
            </div>
          </div>
        </div>
        <dl class="facts">
          <Fact label="Sex">
            {sexWord(rat.sex)}
            {rat.neutered && ', neutered'}
          </Fact>
          <Fact label="Age">{ageOf(rat, now)}</Fact>
          <Fact label="Stage">{STAGE_WORD[stageOf(rat, now)]}</Fact>
          <Fact label="Coat">{rat.coat.name}</Fact>
          <Fact label="Weight">{grams(rat.weight, s.settings.units)}</Fact>
          {!newborn && <Fact label="Temperament">{temperament(rat.personality)}</Fact>}
          <Fact label="Came from">{rat.source === 'bred' ? 'Born here' : rat.source === 'rescue' ? 'A rescue' : 'A breeder'}</Fact>
          <Fact label="With you">{now - rat.acquired < DAY ? 'Since today' : span(now - Math.max(rat.acquired, rat.born))}</Fact>
          {rat.showWins > 0 && <Fact label="Show wins">{rat.showWins}</Fact>}
        </dl>
        <section class="wide">
          <h3>Weight</h3>
          <WeightChart rat={rat} s={s} />
        </section>
        {newborn ? (
          <section>
            <h3>In the nest</h3>
            <PupLines rat={rat} />
            <HealthLine rat={rat} />
          </section>
        ) : (
          <>
            <section>
              <h3>Trust and health</h3>
              <TrustLine rat={rat} />
              <HealthLine rat={rat} />
            </section>
            <section>
              <h3>In the group</h3>
              <SocialLines rat={rat} />
            </section>
            <section>
              <h3>Skills</h3>
              <SkillList rat={rat} />
            </section>
          </>
        )}
        <section>
          <h3>Medical notes</h3>
          <Notes rat={rat} s={s} />
        </section>
        <section class="wide">
          <h3>Family</h3>
          <FamilyTree id={rat.id} />
        </section>
      </div>
    </Win>
  );
}

export function MemorialCard({ m }: { m: Memorial }) {
  return (
    <article class="memorial">
      <span class="portrait oval">{m.photo ? <img src={m.photo} alt={m.rat.name} /> : <Icon name="leaf" size={40} />}</span>
      <h2>{m.rat.name}</h2>
      <p>
        {m.rat.coat.name}, {span(m.died - m.rat.born)} old
      </p>
      <p class="words">{m.words}</p>
      <p class="quiet">{cap(m.cause)}</p>
    </article>
  );
}
function Memories({ s }: { s: GameState }) {
  if (!s.memorials.length)
    return (
      <Empty title="No one to remember yet">
        <p>Rats live two to three years. When one dies, their page is kept here.</p>
      </Empty>
    );
  return (
    <div class="memories">
      {[...s.memorials].reverse().map(m => (
        <MemorialCard key={m.rat.id} m={m} />
      ))}
    </div>
  );
}
