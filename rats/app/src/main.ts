import { makeBus } from './core/bus';
import { hash32 } from './core/rng';
import { newGame } from './core/state';
import type { GameState } from './core/types';
import { Game } from './game/game';
import { patientFetch } from './game/net';
import { autosave, type Autosave } from './save/autosave';
import { createStore } from './save/store';
import { createStart } from './ui/start';

/** About what has to come over the net before the door opens. The bar follows the bytes, so it also moves while one large file is on its way. */
const TO_LOAD = 22e6;
/** Seconds without any progress before loading counts as failed. */
const PATIENCE = 60;

const start = createStart(document.getElementById('app')!),
  bus = makeBus(),
  late: string[] = [];
let game: Game | null = null,
  saving: Autosave | null = null,
  bytes = 0,
  waited = 0,
  steps = 0;
const store = createStore({
  say: text => {
    if (game) game.ui.toast(text);
    else late.push(text);
  },
  flush: async () => saving?.now(),
});

const progress = (text?: string): void => {
  waited = 0;
  start.progress(0.02 + 0.97 * (0.75 * Math.min(1, bytes / TO_LOAD) + 0.25 * steps), text);
};
/** A part that neither comes nor fails would leave the door shut for ever. Counted in ticks, so that a slow device hard at work is not hurried. */
const watch = setInterval(() => {
  if (++waited > PATIENCE) giveUp(new Error('nothing has moved for a long time'));
}, 1000);
function giveUp(e: unknown): void {
  clearInterval(watch);
  console.error(e);
  start.fail(why(e instanceof Error ? e.message : String(e)));
  // Out of reach of the net: go on by itself once it is back.
  addEventListener('online', () => location.reload());
}
patientFetch(n => {
  bytes += n;
  progress();
});

/** Puts another home in place of this one. Loading it afresh is the surest way to leave nothing of the old one behind. */
async function moveInto(next: GameState): Promise<void> {
  saving?.stop();
  saving = null;
  game?.stop();
  await store.save(next);
  location.reload();
}

/** The graphics are gone for good in this page: keep the home safe and begin the page again. */
async function comeBack(): Promise<void> {
  if (!saving) {
    start.fail(why('WebGL'));
    return;
  }
  await saving.now();
  location.reload();
}

const why = (text: string): string =>
  /newer version/.test(text)
    ? text
    : typeof WebGL2RenderingContext === 'undefined'
      ? 'This browser cannot draw the room (it has no WebGL 2). A newer version, or another browser, will.'
      : /floating point/.test(text)
        ? 'The graphics chip in this device is too old to draw the room.'
        : /WebGL|context/i.test(text)
          ? 'This device could not start 3D graphics. Close other tabs or restart the browser, then try again.'
          : 'Something did not load. Check the connection and try again.';

async function boot(): Promise<void> {
  progress('Opening the door');
  const params = new URLSearchParams(location.search),
    found = params.has('fresh') ? null : await store.load();
  const seed = params.has('seed') ? Number(params.get('seed')) : hash32(`${Date.now()} ${performance.now()}`) >>> 1;
  const state = found ?? newGame(seed);

  game = await Game.load({
    canvas: document.getElementById('view') as HTMLCanvasElement,
    uiRoot: document.getElementById('ui')!,
    bus,
    state,
    returning: found !== null,
    onProgress: (p, text) => {
      steps = Math.max(steps, p);
      progress(text);
    },
    onExport: () => store.toText(state),
    onImport: async text => {
      try {
        await moveInto(store.fromText(text));
        return null;
      } catch (e) {
        return e instanceof Error ? e.message : 'That file could not be opened.';
      }
    },
    onNewGame: () => void moveInto(newGame(hash32(`${Date.now()}`) >>> 1)),
    onDark: () => void comeBack(),
  });
  const g = game;
  if (params.has('dev')) Object.assign(window, { __rats: g });
  clearInterval(watch);
  g.start();
  await start.ready(found !== null);
  g.begin();
  saving = autosave(() => state, store, bus);
  for (const text of late.splice(0)) g.ui.toast(text);
  if (g.news) g.ui.away(g.news.lines, g.news.ratId);
}

boot().catch(giveUp);
