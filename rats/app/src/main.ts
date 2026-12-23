import { makeBus } from './core/bus';
import { hash32 } from './core/rng';
import { newGame } from './core/state';
import type { GameState } from './core/types';
import { Game } from './game/game';
import { autosave, type Autosave } from './save/autosave';
import { createStore } from './save/store';
import { createStart } from './ui/start';

const start = createStart(document.getElementById('app')!), bus = makeBus();
let game: Game | null = null, saving: Autosave | null = null;
const store = createStore({ say: text => { if (game) game.ui.toast(text); else late.push(text); } }), late: string[] = [];

/** Puts another home in place of this one. Loading it afresh is the surest way to leave nothing of the old one behind. */
async function moveInto(next: GameState): Promise<void> {
  saving?.stop(); saving = null; game?.stop();
  await store.save(next);
  location.reload();
}

async function boot(): Promise<void> {
  start.progress(0.02, 'Opening the door');
  const params = new URLSearchParams(location.search), found = params.has('fresh') ? null : await store.load();
  const seed = params.has('seed') ? Number(params.get('seed')) : hash32(`${Date.now()} ${performance.now()}`) >>> 1;
  const state = found ?? newGame(seed);

  game = await Game.load({
    canvas: document.getElementById('view') as HTMLCanvasElement, uiRoot: document.getElementById('ui')!, bus, state, returning: found !== null,
    onProgress: (p, text) => start.progress(0.04 + 0.95 * p, text),
    onExport: () => store.toText(state),
    onImport: async text => { try { await moveInto(store.fromText(text)); return null; } catch (e) { return e instanceof Error ? e.message : 'That file could not be opened.'; } },
    onNewGame: () => void moveInto(newGame(hash32(`${Date.now()}`) >>> 1)),
  });
  const g = game;
  if (params.has('dev')) Object.assign(window, { __rats: g });
  g.start();
  await start.ready(found !== null);
  g.begin();
  saving = autosave(() => state, store, bus);
  for (const text of late.splice(0)) g.ui.toast(text);
  for (const line of g.news) g.ui.toast(line);
}

boot().catch((e: unknown) => {
  console.error(e);
  const text = e instanceof Error ? e.message : String(e);
  start.fail(/newer version/.test(text) ? text : /WebGL|context/i.test(text) ? 'This device could not start 3D graphics. Close other tabs or restart the browser, then try again.' : 'Something did not load. Check the connection and try again.');
});
