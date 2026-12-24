import { describe, expect, it } from 'vitest';
import { createBack } from '../src/ui/back';

/**
 * A tab with one page before the game, as a browser keeps it: going back takes a moment, and forgets nothing. Its Back button passes over
 * the whole page once that has added an entry without a press since the last step back (Chrome's history manipulation intervention).
 */
function tab(o: { refuse?: boolean; trivial?: boolean; state?: unknown } = {}) {
  const list: unknown[] = ['before', null];
  if (o.state) list.push(o.state);
  let at = list.length - 1,
    pending = 0,
    pressed = true,
    skip = false;
  const w = new EventTarget() as unknown as Window,
    history = {
      get length() {
        return o.trivial ? 1 : list.length;
      },
      get state() {
        return typeof list[at] === 'string' ? null : list[at];
      },
      pushState(s: unknown) {
        if (o.refuse) throw new DOMException('no', 'SecurityError');
        if (o.trivial) return;
        list.length = ++at;
        list.push(s);
        if (!pressed) skip = true;
      },
      go(n: number) {
        pending -= n;
      },
    };
  Object.assign(w, { history });
  return {
    w,
    list,
    /** What was asked for happens. */
    settle() {
      if (!pending) return;
      at = Math.max(0, at - pending);
      pending = 0;
      pressed = false;
      if (at) (w as unknown as EventTarget).dispatchEvent(new Event('popstate'));
    },
    /** A finger on the page. */
    touch() {
      pressed = true;
      skip = false;
    },
    /** The button of the browser. */
    button: () => (skip ? (at = 0) : (pending = 1)),
    get gone() {
      return at === 0;
    },
    /** The page round this frame goes somewhere. */
    around: () => {
      list.length = ++at;
      list.push('elsewhere');
    },
    forward() {
      if (at < list.length - 1) {
        at++;
        (w as unknown as EventTarget).dispatchEvent(new Event('popstate'));
      }
    },
  };
}
/** Things that lie over the room, one on the other. */
function game(t: ReturnType<typeof tab>) {
  const layers: string[] = [],
    back = createBack(() => layers.pop(), t.w),
    frame = (): void => {
      back.sync(layers.length);
      t.settle();
      back.sync(layers.length);
    };
  frame();
  return {
    layers,
    frame,
    /** By a press on the page. */
    open(...names: string[]) {
      t.touch();
      layers.push(...names);
      frame();
    },
    shut(n = 1) {
      t.touch();
      layers.length -= n;
      frame();
    },
    press() {
      t.button();
      t.settle();
      if (!t.gone) frame();
    },
  };
}

describe('the Back button', () => {
  it('closes one layer after the other, pressed again and again, and leaves from the bare room at once', () => {
    const t = tab(),
      g = game(t);
    g.open('lean');
    g.open('card');
    g.open('laptop', 'page');
    for (const left of [3, 2, 1, 0]) {
      g.press();
      expect(g.layers.length).toBe(left);
      expect(t.gone).toBe(false);
    }
    g.press();
    expect(t.gone).toBe(true);
  });
  it('has nothing left to undo when layers were closed by their own buttons, however often', () => {
    const t = tab(),
      g = game(t);
    for (let i = 0; i < 5; i++) {
      g.open('laptop', 'page');
      g.shut(i % 2 ? 2 : 1);
      if (!(i % 2)) g.shut();
    }
    expect(t.list.length).toBe(4);
    g.press();
    expect(t.gone).toBe(true);
  });
  it('clears up after a reload in the middle of something, and after a step forward', () => {
    const t = tab({ state: { mark: 'small-hours', layer: 1 } }),
      g = game(t);
    t.forward();
    g.frame();
    g.press();
    expect(t.gone).toBe(true);
  });
  it('never undoes a step of the page round it', () => {
    const t = tab(),
      g = game(t);
    g.open('laptop');
    t.around();
    g.shut();
    expect(t.list[t.list.length - 1]).toBe('elsewhere');
    expect(t.gone).toBe(false);
  });
  it('stays out of the way where the history is refused or not kept', () => {
    for (const o of [{ refuse: true }, { trivial: true }]) {
      const t = tab(o),
        g = game(t);
      g.open('laptop', 'page');
      g.frame();
      expect(g.layers.length).toBe(2);
      g.shut(2);
      expect(t.gone).toBe(false);
    }
  });
});
