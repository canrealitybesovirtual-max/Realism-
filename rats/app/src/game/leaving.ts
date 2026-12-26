/** A rat that is gone from the records does not vanish from under one's eyes. */
import type { RatId, RatView } from '../core/types';

export interface LeavingOptions {
  /** Take its body out of the room. */
  remove(v: RatView): void;
  /** Can the cage be seen right now? */
  seen(): boolean;
  /** Close the eyes for a moment, and do this meanwhile. */
  blink(what: () => void): void;
}

export class Leaving {
  /** Those who have died lie as they fell asleep, until you have said goodbye. */
  private readonly asleep = new Map<RatId, RatView>();
  private readonly going: RatView[] = [];
  constructor(private readonly o: LeavingOptions) {}

  gone(id: RatId, v: RatView, died: boolean): void {
    if (died) this.asleep.set(id, v);
    else this.take(v);
  }
  goodbye(id: RatId): void {
    const v = this.asleep.get(id);
    if (!v) return;
    this.asleep.delete(id);
    this.take(v);
  }
  private take(v: RatView): void {
    if (!this.o.seen()) {
      this.o.remove(v);
      return;
    }
    // Several that go at once go behind the same closed eyes.
    this.going.push(v);
    if (this.going.length === 1) this.o.blink(() => this.going.splice(0).forEach(w => this.o.remove(w)));
  }
}
