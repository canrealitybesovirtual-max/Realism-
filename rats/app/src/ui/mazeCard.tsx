/** Beside the maze: how the last run went, and a small bar for each run before it, so one can see a way being learned. */
import type { MazeRun, RatId } from '../core/types';
import { runsHere } from '../player/pegs';
import { useApp } from './ctx';
import type { MazeTale } from './mazeTale';
import { Portrait } from './parts';
import { plural } from './text';

/** Bars that fit on the card. */
const SHOWN = 12;
const secs = (n: number): string => `${n < 10 ? n.toFixed(1) : Math.round(n)} s`;
/** "12 s", and "0.8 s" for small steps. */
const gain = (n: number): string => (n < 3 ? `${n.toFixed(1)} s` : `${Math.round(n)} s`);
const way = (metres: number, errors: number): string =>
  `${metres.toFixed(1)} m, ${errors === 0 ? 'no wrong turn' : errors === 1 ? 'one wrong turn' : plural(errors, 'wrong turn')}`;
export const runText = (r: MazeRun): string => way(r.length, r.errors);

/** What a run means beside the ones before it. */
export function compare(runs: readonly MazeRun[], k: number): string {
  const r = runs[k]!;
  if (k === 0) return 'The first run: everything was new.';
  let best = 0;
  for (let i = 1; i < k; i++) if (runs[i]!.seconds < runs[best]!.seconds) best = i;
  const first = runs[0]!.seconds - r.seconds;
  if (r.seconds < runs[best]!.seconds) return `Best so far, ${gain(first)} quicker than the first run.`;
  const than = first > 0.5 ? `${gain(first)} quicker than the first run. ` : '';
  return `${than}Best so far: ${secs(runs[best]!.seconds)} on run ${best + 1}.`;
}

interface Props {
  running: RatId | null;
  since: number;
  at: number | null;
  tale: MazeTale;
  onPick(k: number | null): void;
}
export function MazeCard({ running, since, at, tale, onPick }: Props) {
  const app = useApp(),
    s = app.getState(),
    here = runsHere(s),
    who = running ?? here[here.length - 1]?.ratId,
    rat = who ? s.rats[who] : undefined;
  if (!rat) return null;
  const runs = here.filter(r => r.ratId === rat.id),
    from = Math.max(0, runs.length - SHOWN),
    shown = runs.slice(from),
    k = running ? null : at !== null && runs[at] ? at : runs.length - 1,
    run = k === null ? null : runs[k]!,
    top = Math.max(...shown.map(r => r.seconds), running ? since : 0, 1),
    player = app.player(),
    { length, errors } = app.minds().soFar,
    all = !!player.runsShown && player.runsShown.length > 1;
  const best = runs.reduce((b, r, i) => (r.seconds < runs[b]!.seconds ? i : b), 0);
  return (
    <section class="mazecard" aria-label="Maze runs">
      <header>
        <Portrait of={rat.id} size={48} />
        <div>
          <b>{run ? `${rat.name}: ${secs(run.seconds)}` : `${rat.name} is on the way`}</b>
          <small>{run ? runText(run) : `${since} s, ${way(length, errors)}`}</small>
        </div>
      </header>
      <p role="status">{run ? compare(runs, k!) : tale.line(rat, runs.length)}</p>
      {(shown.length > 1 || (running && shown.length > 0)) && (
        <ol class="runbars">
          {shown.map((r, i) => (
            <li key={r.bio}>
              <button
                class={`${from + i === best ? 'best' : ''} ${from + i === k ? 'on' : ''}`}
                aria-label={`Run ${from + i + 1}: ${secs(r.seconds)}, ${runText(r)}`}
                aria-pressed={from + i === k}
                disabled={!!running}
                onClick={() => {
                  onPick(from + i);
                  player.showRuns([r]);
                }}
              >
                <i style={{ height: `${Math.max(5, (r.seconds / top) * 100)}%` }} />
              </button>
              <small>{from + i + 1}</small>
            </li>
          ))}
          {running && (
            <li key="now" class="now">
              <span>
                <i style={{ height: `${Math.max(5, (since / top) * 100)}%` }} />
              </span>
              <small>{runs.length + 1}</small>
            </li>
          )}
        </ol>
      )}
      {!running && (
        <button
          class="btn small"
          aria-pressed={!!player.runsShown}
          onClick={() => {
            onPick(null);
            player.showRuns(player.runsShown ? null : runs);
            app.live.bump();
          }}
        >
          {player.runsShown ? (all ? 'Hide the ways' : 'Hide the way') : runs.length > 1 ? 'Show the ways taken' : 'Show the way taken'}
        </button>
      )}
      {!running && all && (
        <p class="ramp">
          first run <i /> last run
        </p>
      )}
    </section>
  );
}
