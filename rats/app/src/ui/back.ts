/**
 * The Back button of a phone, and the swipe that means the same: closes what lies on top, and leaves the page only from the bare room.
 *
 * Every open layer has one entry in the history, made while the press that opened it still counts. Making them later, from the Back button
 * itself, would not do: Chrome skips all entries of a page that adds one without a press since the last step back, so the second Back in
 * a row would leave the game. Closed by its own button, a layer takes its entry along, so that Back never does nothing.
 * Where a page may not touch the history (some frames), all of this stays out of the way.
 */
const MARK = 'small-hours';

export interface Back {
  /** Every frame, with the number of layers that lie over the room; does something only when that has changed. */
  sync(layers: number): void;
  dispose(): void;
}
/** `close`: the way out of the top layer. */
export function createBack(close: () => void, w: Window = window): Back {
  const { history } = w;
  /** Entries of ours below the present one, that one included. */
  let at = 0,
    /** Entries of ours are being taken away; until that has happened the history is not where it seems. */
    leaving = false,
    refused = false,
    length = 0;
  const depth = (): number => {
    const s = history.state as { mark?: string; layer?: number } | null;
    return s?.mark === MARK ? s.layer! : 0;
  };
  try {
    // After a reload in the middle of something its entries are still there.
    at = depth();
    length = history.length;
  } catch {
    refused = true;
  }
  const onPop = (): void => {
    const was = at;
    at = depth();
    if (leaving) leaving = false;
    else for (let i = at; i < was; i++) close();
  };
  w.addEventListener('popstate', onPop);
  return {
    sync(layers) {
      if (refused || leaving || layers === at) return;
      try {
        for (; at < layers && !refused; at++) {
          history.pushState({ mark: MARK, layer: at + 1 }, '');
          length = history.length;
          // A frame that keeps no history of its own: nothing was added, so there is nothing to go back to.
          refused = length < 2;
        }
        if (at === layers || refused) return;
        if (history.length === length) {
          leaving = true;
          history.go(layers - at);
        }
        // The page around this frame has gone somewhere meanwhile: a step back would be a step of its own. Ours are left lying.
        else at = layers;
      } catch {
        refused = true;
        leaving = false;
      }
    },
    dispose: () => w.removeEventListener('popstate', onPop),
  };
}
