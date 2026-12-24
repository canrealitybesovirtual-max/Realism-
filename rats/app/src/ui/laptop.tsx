/** The laptop's own calm system: a sky that follows the clock, a rail of programs, one window at a time. */
import type { FunctionComponent } from 'preact';
import { useEffect, useRef } from 'preact/hooks';
import { useApp } from './ctx';
import { upcoming } from './events';
import type { Notice } from './hud';
import { ALERT_ICON, Icon } from './icons';
import { APPS, APP_NAME, NavCtx, useNav, type AppId, type Nav } from './nav';
import { DayCurve, Portrait } from './parts';
import { ageDays, ago, clock, dayNumber, hourOf, listWords, money, until } from './text';
import { Adopt } from './apps/adopt';
import { Breeding } from './apps/breeding';
import { Homes } from './apps/homes';
import { Rats } from './apps/rats';
import { Settings } from './apps/settings';
import { Supplies } from './apps/supplies';
import { Training } from './apps/training';

const VIEW: Record<AppId, FunctionComponent> = {
  adopt: Adopt,
  supplies: Supplies,
  rats: Rats,
  breeding: Breeding,
  training: Training,
  homes: Homes,
  settings: Settings,
};

const skyName = (h: number) => (h < 5 || h >= 21 ? 'night' : h < 8 ? 'dawn' : h < 17 ? 'noon' : 'evening');

/** When rats get up for the evening. */
const DUSK = 18.5;
/** Who is awake just now, in words: looked up among the rats themselves, not read off the clock. */
export function awake(up: readonly string[], all: number, h: number): string {
  if (!up.length) {
    const wait = h > 6 ? Math.round(DUSK - h) : 0,
      they = all > 1 ? 'Everyone is' : 'Your rat is';
    return wait > 2 ? `${they} asleep. Evening is in about ${wait} hours.` : `${they} taking a nap.`;
  }
  if (up.length === all) return all > 1 ? 'Everyone is up.' : `${up[0]} is up.`;
  return up.length < 3 ? `${listWords(up)} ${up.length > 1 ? 'are' : 'is'} up, the others asleep.` : `${up.length} of ${all} are up.`;
}
const SLEEP: ReadonlySet<string> = new Set(['sleepCurl', 'sleepPile', 'sleepFlat']);

/** Everybody at home, the ones who trust you most first. Pups in the nest are left in peace. */
function Household() {
  const s = useApp().getState(),
    nav = useNav(),
    all = Object.values(s.rats)
      .filter(r => ageDays(r, s.time.bio) > 21)
      .sort((a, b) => b.trust - a.trust);
  if (!all.length) return null;
  const shown = all.length > FACES ? all.slice(0, FACES - 1) : all;
  return (
    <ul class="faces" aria-label="At home">
      {shown.map(r => (
        <li key={r.id}>
          <button onClick={() => nav.go({ app: 'rats', id: r.id })}>
            <Portrait of={r.id} size={60} />
            <span>{r.name}</span>
          </button>
        </li>
      ))}
      {all.length > shown.length && (
        <li>
          <button onClick={() => nav.go({ app: 'rats' })}>
            <b>+{all.length - shown.length}</b>
            <span>Everyone</span>
          </button>
        </li>
      )}
    </ul>
  );
}
const FACES = 6;

function Home() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    now = s.time.bio,
    h = hourOf(now);
  const next = upcoming(s).slice(0, 3),
    news = s.alerts
      .filter(a => !a.read)
      .slice(-3)
      .reverse(),
    // (Pups in the nest sleep and drink; they are not counted.)
    grown = Object.values(s.rats).filter(r => ageDays(r, now) > 21),
    n = Object.keys(s.rats).length,
    minds = app.minds(),
    up = grown.filter(r => !SLEEP.has(minds.runtimes.get(r.id)?.act.id ?? '')).map(r => r.name);
  // What has been shown here is no longer news.
  useEffect(() => () => app.commands.readAlerts(), []);
  return (
    <div class="home scroll">
      <div class="skyclock">
        <p class="big">{clock(now)}</p>
        <p>
          Day {dayNumber(now)}. {n === 0 ? 'The cage is empty.' : awake(up, grown.length, h)}
        </p>
        <DayCurve hour={h} w={520} h={120} big />
        <Household />
      </div>
      <ul class="grid">
        {APPS.map(a => (
          <li key={a}>
            <button onClick={() => nav.go({ app: a })}>
              <i>
                <Icon name={a} size={28} />
              </i>
              {APP_NAME[a]}
            </button>
          </li>
        ))}
      </ul>
      <div class="notes">
        {n === 0 && (
          <section>
            <h3>Start here</h3>
            <p>Rats are happiest in pairs or more. See who needs a home.</p>
            <button class="btn" onClick={() => nav.go({ app: 'adopt' })}>
              Meet the rats
            </button>
          </section>
        )}
        <section>
          <h3>Coming up</h3>
          {next.length === 0 && <p>Nothing planned.</p>}
          <ul>
            {next.map(e => (
              <li key={e.text}>
                <span>{e.text}</span>
                <small>{until(e.bio, now)}</small>
              </li>
            ))}
          </ul>
        </section>
        {news.length > 0 && (
          <section>
            <h3>News</h3>
            <ul>
              {news.map(a => (
                <li key={a.id}>
                  <Icon name={ALERT_ICON[a.kind]} size={18} />
                  {a.ratId && s.rats[a.ratId] ? (
                    <button class="more" onClick={() => nav.go({ app: 'rats', id: a.ratId! })}>
                      {a.text}
                    </button>
                  ) : (
                    <span>{a.text}</span>
                  )}
                  <small>{ago(a.bio, now)}</small>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

/** One line of news in the bar at the top, where it covers nothing one is reading. */
function BarNews({ list, drop }: { list: readonly Notice[]; drop(id: number): void }) {
  const app = useApp(),
    n = list[list.length - 1];
  return (
    <div class="barnews" role="status" aria-live="polite">
      {n && (
        <button
          key={n.id}
          class={`n-${n.kind}`}
          onClick={() => {
            drop(n.id);
            if (n.ratId && app.getState().rats[n.ratId]) app.openRat(n.ratId);
          }}
        >
          <Icon name={ALERT_ICON[n.kind]} size={18} />
          <span>{n.text}</span>
          {list.length > 1 && <small>+{list.length - 1}</small>}
        </button>
      )}
    </div>
  );
}

export function Laptop({ nav, news, drop }: { nav: Nav; news: readonly Notice[]; drop(id: number): void }) {
  const app = useApp(),
    s = app.getState(),
    View = nav.at ? VIEW[nav.at.app] : Home,
    box = useRef<HTMLDivElement>(null);
  useEffect(() => box.current!.focus({ preventScroll: true }), []);
  return (
    <NavCtx.Provider value={nav}>
      <div ref={box} tabIndex={-1} class={`os sky-${skyName(hourOf(s.time.bio))} ${nav.at ? 'inapp' : ''}`}>
        <header class="osbar">
          <button class="osbtn" onClick={() => nav.go(null)} aria-label="Desktop">
            <Icon name="desktop" size={19} />
          </button>
          <BarNews list={news} drop={drop} />
          <span class="purse">{money(s.economy.money)}</span>
          <span class="oclock">{clock(s.time.bio)}</span>
          <button class="osbtn leave" onClick={app.closeLaptop}>
            <Icon name="power" size={17} />
            Leave
          </button>
        </header>
        <nav class="rail" aria-label="Programs">
          {APPS.map(a => (
            <button key={a} aria-current={nav.at?.app === a ? 'page' : undefined} onClick={() => nav.go({ app: a })}>
              <Icon name={a} size={21} />
              <span>{APP_NAME[a]}</span>
            </button>
          ))}
        </nav>
        <main>
          <View />
        </main>
      </div>
    </NavCtx.Provider>
  );
}
