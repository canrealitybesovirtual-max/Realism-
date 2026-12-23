/** How the clicker works, how sure each rat is of each cue, and the maze with every run on record. */
import { useState } from 'preact/hooks';
import { TRICKS, type MazeRun, type Rat, type TrickId } from '../../core/types';
import { LineChart } from '../chart';
import { useApp } from '../ctx';
import { MazeBoard, readMaze } from '../mazeBoard';
import { useNav } from '../nav';
import { Empty, Meter, Portrait } from '../parts';
import { ago, nameOf, plural, skillWord, TRICK_LABEL } from '../text';
import { Tabs, Win } from '../win';

const TABS = [
  { id: 'cues', text: 'Cues' },
  { id: 'maze', text: 'Maze' },
] as const;

export function Training() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    page = nav.at?.page === 'maze' ? 'maze' : 'cues';
  return (
    <Win
      title="Training"
      page={page}
      tools={<Tabs at={page} tabs={TABS} onPick={t => nav.go({ app: 'training', page: t, ...(nav.at?.id ? { id: nav.at.id } : {}) })} />}
    >
      {Object.keys(s.rats).length === 0 ? (
        <Empty title="Nobody to teach yet">
          <p>Rats learn fast and love to work for a sunflower heart.</p>
          <button class="btn" onClick={() => nav.go({ app: 'adopt' })}>
            Meet the rats
          </button>
        </Empty>
      ) : page === 'maze' ? (
        <Maze />
      ) : (
        <Cues />
      )}
    </Win>
  );
}

function RatPick({ rat, onPick }: { rat: Rat; onPick(id: string): void }) {
  const s = useApp().getState(),
    rats = Object.values(s.rats).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <label class="ratpick">
      <Portrait of={rat.id} size={56} />
      <span class="vh">Rat</span>
      <select class="field" value={rat.id} onChange={e => onPick(e.currentTarget.value)}>
        {rats.map(r => (
          <option key={r.id} value={r.id}>
            {r.name}
          </option>
        ))}
      </select>
    </label>
  );
}
/** The rat picked last, else the one with the most practice. */
function useRat(): [Rat, (id: string) => void] {
  const nav = useNav(),
    s = useApp().getState(),
    tries = (r: Rat) => Object.values(r.skills).reduce((n, k) => n + (k?.trials ?? 0), 0);
  const rat = (nav.at?.id && s.rats[nav.at.id]) || Object.values(s.rats).sort((a, b) => tries(b) - tries(a))[0]!;
  return [rat, id => nav.go({ ...nav.at!, id })];
}

const HOW: Record<TrickId, string> = {
  come: 'Call from a little way off and reward the first step toward you.',
  spin: 'Lead the nose round with a treat, then with an empty hand.',
  stand: 'Hold the treat just above the nose.',
  fetch: 'Needs a ball. Mark a sniff, then a touch, then a lift.',
  jump: 'Needs the jumping platforms. Start close together.',
  lever: 'Needs the lever. Mark any touch at first.',
  maze: 'Practice alone does it: the goal pays.',
};

function Cues() {
  const s = useApp().getState(),
    [rat, pick] = useRat(),
    now = s.time.bio;
  return (
    <div class="cuespage">
      <ol class="howto">
        <li>First teach what the click means: click, then give a treat straight away. Do this ten or fifteen times.</li>
        <li>Hold a treat near the nose, give a cue and wait. Click the very moment it happens. A small beginning counts.</li>
        <li>Follow every click with a treat within a second or two. A late treat teaches whatever came last.</li>
        <li>Stop after about twenty tries, while it is still fun. A little every evening beats one long session.</li>
      </ol>
      <section>
        <RatPick rat={rat} onPick={pick} />
        <table class="cuetable">
          <thead>
            <tr>
              <th scope="col">Cue</th>
              <th scope="col">How sure {rat.name} is</th>
              <th scope="col">Tries</th>
              <th scope="col">Last time</th>
            </tr>
          </thead>
          <tbody>
            {TRICKS.map(t => {
              const k = rat.skills[t],
                tried = k && k.trials > 0;
              return (
                <tr key={t}>
                  <th scope="row">
                    {TRICK_LABEL[t]}
                    <small>{HOW[t]}</small>
                  </th>
                  <td>
                    <span>{tried ? skillWord(k.level) : 'Not tried yet'}</span>
                    <Meter v={tried ? k.level : 0} tone="accent" label={TRICK_LABEL[t]} />
                  </td>
                  <td>{tried ? k.trials : ''}</td>
                  <td>{tried ? ago(k.lastBio, now) : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function Runs({ runs, shown, onShow }: { runs: readonly MazeRun[]; shown: MazeRun | null; onShow(r: MazeRun): void }) {
  const s = useApp().getState();
  return (
    <table class="runs">
      <thead>
        <tr>
          <th scope="col">Run</th>
          <th scope="col">Time</th>
          <th scope="col">Distance</th>
          <th scope="col">Wrong turns</th>
          <th scope="col">When</th>
        </tr>
      </thead>
      <tbody>
        {runs
          .map((r, i) => ({ r, n: i + 1 }))
          .slice(-12)
          .reverse()
          .map(({ r, n }) => (
            <tr key={r.bio} class={r === shown ? 'on' : ''}>
              <th scope="row">
                <button class="link" aria-pressed={r === shown} aria-label={`Show the path of run ${n}`} onClick={() => onShow(r)}>
                  {n}
                </button>
              </th>
              <td>{r.seconds.toFixed(1)} s</td>
              <td>{r.length.toFixed(1)} m</td>
              <td>{r.errors}</td>
              <td>{ago(r.bio, s.time.bio)}</td>
            </tr>
          ))}
      </tbody>
    </table>
  );
}

function Maze() {
  const app = useApp(),
    nav = useNav(),
    s = app.getState(),
    [rat, pick] = useRat(),
    minds = app.minds(),
    running = minds.mazeRat;
  const [show, setShow] = useState<MazeRun | null>(null);
  const has = s.items.some(i => i.zone === 'maze') || ['mazeWall', 'mazeStart', 'mazeGoal'].some(k => (s.economy.stock[k] ?? 0) > 0);
  if (!has)
    return (
      <Empty title="A maze starts with the kit">
        <p>Twelve walls, a start and a goal. Build it on the floor and watch the way get shorter run by run.</p>
        <button class="btn main" onClick={() => nav.go({ app: 'supplies' })}>
          See the maze kit
        </button>
      </Empty>
    );
  const runs = s.maze.runs.filter(r => r.ratId === rat.id),
    shown = show && runs.includes(show) ? show : (runs[runs.length - 1] ?? null),
    info = readMaze(s);
  const start = () => {
    if (info.steps === null) {
      app.toast('There is no way from start to goal. Fold a wall first.');
      return;
    }
    if (!minds.startMaze(rat.id, s)) {
      app.toast(`${rat.name} is not up for a run right now. Try again when ${rat.sex === 'f' ? 'she' : 'he'} is awake and settled.`);
      return;
    }
    app.closeLaptop();
    app.player().enter('maze');
  };
  const from = Math.max(0, runs.length - 40),
    pts = runs.slice(from).map((r, i) => ({ x: from + i + 1, y: r.seconds })),
    step = Math.max(1, Math.ceil(pts.length / 8));
  return (
    <div class="mazepage">
      <MazeBoard run={shown} locked={running !== null} />
      <div class="mazeside">
        <div class="go">
          <RatPick
            rat={rat}
            onPick={id => {
              setShow(null);
              pick(id);
            }}
          />
          {running ? (
            <button
              class="btn"
              onClick={() => {
                minds.stopMaze(s);
                app.live.bump();
              }}
            >
              Stop {nameOf(s, running)}'s run
            </button>
          ) : (
            <button class="btn main" onClick={start}>
              Start a run
            </button>
          )}
        </div>
        {runs.length === 0 ? (
          <p class="quiet">{rat.name} has not run this maze. The first run is always the longest.</p>
        ) : (
          <>
            <h3>Time to the goal</h3>
            {pts.length > 1 ? (
              <LineChart
                points={pts}
                height={190}
                zero
                dots={pts.length < 25}
                fx={String}
                fy={y => `${y} s`}
                xTicks={pts.filter((_, i) => i % step === 0).map(p => p.x)}
                label={`Seconds per run for ${rat.name}, ${plural(runs.length, 'run')}. The last took ${runs[runs.length - 1]!.seconds.toFixed(1)} seconds.`}
                tip={i => ({
                  value: `${pts[i]!.y.toFixed(1)} s`,
                  note: `run ${pts[i]!.x}, ${plural(runs[from + i]!.errors, 'wrong turn')}`,
                })}
              />
            ) : (
              <p class="quiet">One run so far: {runs[0]!.seconds.toFixed(1)} seconds. The line begins with the second.</p>
            )}
            <Runs runs={runs} shown={shown} onShow={setShow} />
          </>
        )}
      </div>
    </div>
  );
}
