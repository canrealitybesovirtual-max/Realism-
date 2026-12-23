/** Several windows of the game share one save. Only the newest may write it. */

const NAME = 'rats-save';
/** How long to wait for another window to put its save down (milliseconds). One that is asleep does not answer. */
const PATIENCE = 2000;

/**
 * Takes the save over from any other window: asks it to write down where it is and waits for that. `flush` is called when a newer window
 * asks the same of this one, `lost` when it has taken over.
 */
export async function takeOver(flush: () => Promise<void>, lost: () => void): Promise<void> {
  if (typeof window === 'undefined' || !navigator.locks) return;
  let mine = false;
  if (typeof BroadcastChannel !== 'undefined') {
    const talk = new BroadcastChannel(NAME);
    const { held } = await navigator.locks.query();
    if (held?.some((l) => l.name === NAME)) {
      await new Promise<void>((done) => {
        const late = setTimeout(done, PATIENCE);
        talk.onmessage = (e) => {
          if (e.data !== 'saved') return;
          clearTimeout(late);
          done();
        };
        talk.postMessage('mine now');
      });
    }
    talk.onmessage = (e) => {
      if (mine && e.data === 'mine now') void flush().finally(() => talk.postMessage('saved'));
    };
  }
  navigator.locks
    .request(NAME, { steal: true }, () => {
      mine = true;
      return new Promise<never>(() => undefined);
    })
    .catch((e: DOMException) => {
      mine = false;
      if (e.name === 'AbortError') lost();
    });
}
