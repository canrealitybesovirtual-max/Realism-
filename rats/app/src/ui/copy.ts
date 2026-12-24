/** A copy of the home in a file of the player's own, and the one time the game speaks of it by itself. */
import { handOver } from '../save/host';
import { forgets, keep } from '../save/keep';
import type { AppCtx, Ask } from './ctx';
import { dayNumber } from './text';

type App = Pick<AppCtx, 'onExport' | 'toast' | 'getState'>;

export async function keepCopy(app: App): Promise<void> {
  void keep(true).catch(() => undefined);
  const file = new File([app.onExport()], `small-hours-day-${dayNumber(app.getState().time.bio)}.json`, { type: 'application/json' }),
    taken = await handOver(file);
  if (taken !== null) return app.toast(taken ? 'Your copy is in your downloads.' : 'No copy was saved this time.');
  // On a phone the sheet for sharing also puts it among the files, which a plain download does not do everywhere.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] }))
    try {
      await navigator.share({ files: [file] });
      app.toast('Your copy is where you put it.');
      return;
    } catch (e) {
      if ((e as DOMException).name === 'AbortError') return;
    }
  const url = URL.createObjectURL(file),
    a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  app.toast('Your copy is in your downloads.');
}

/** Seconds of play, or days in the game, until a home is worth a word about losing it. */
const PLAYED = 600,
  DAYS = 3;

/** Safari deletes what a page has saved after a week without a visit. Said once, calmly, with both ways out. */
export function keepCard(app: App, played: number): Ask | null {
  const { seen, time } = app.getState();
  if (seen['keep'] || (played < PLAYED && dayNumber(time.bio) <= DAYS) || !forgets()) return null;
  seen['keep'] = true;
  const how = navigator.maxTouchPoints
    ? 'On your Home Screen it is safe as well (Share, then Add to Home Screen)'
    : 'In your Dock it is safe as well (File, then Add to Dock)';
  return {
    title: 'Keep this home safe',
    body: `After seven days of browsing without a visit here, Safari deletes what this page has saved. A copy in your files can always bring everyone back. ${how}: it opens empty there, and Import in its settings takes your copy.`,
    yes: 'Keep a copy',
    no: 'Later',
    onYes: () => void keepCopy(app),
  };
}
