/** The few things one can do right now, in plain words. Built a few times a second; keys and buttons always run the present list, never an old one. */
import { DAY, TRICKS, type ItemKind, type PlacedItem, type PlayerMode, type Prompt, type RatId, type TrickId } from '../core/types';
import type { Act } from './player';
import { within } from './touching';
import { EASY, RIDES } from './carrying';
import { lampText } from './chores';
import { nameOf } from './ctx';
import { ITEM_NAME } from './placing';
import { isMaze } from '../world/kinds';

export const CUE_WORD: Record<TrickId, string> = {
  come: 'Call: come',
  spin: 'Cue: spin',
  stand: 'Cue: stand up',
  fetch: 'Cue: fetch',
  jump: 'Cue: jump',
  lever: 'Cue: press the lever',
  maze: 'Cue: maze',
};
/** Tricks that answer to a sign; the maze is learned by running it. */
export const CUES: readonly TrickId[] = TRICKS.filter(t => t !== 'maze');
const FILL: Partial<Record<ItemKind, string>> = { foodBowl: 'Fill the food bowl', waterBottle: 'Fresh water', nestBox: 'Add nesting paper' };
/** More than this nobody reads. The way back (X) always has its place, the last one. */
const MOST = 4,
  BACK = 'X';
/** Days until a pup sees; before that being shy of you is not the word for it. */
const BLIND = 14 * DAY;

interface Offer {
  key: string;
  text: string;
  act: () => void;
}
export class Prompts {
  private list: Prompt[] = [];
  private next: Offer[] = [];
  private back: Offer | null = null;
  /** For whom, and where, that was made. */
  private of: Act | null = null;
  private mode: PlayerMode = 'intro';
  private moving: PlacedItem | null = null;
  private add(key: string, text: string, act: () => void): void {
    if (key === BACK) this.back ??= { key, text, act };
    else if (!this.next.some(p => p.key === key || p.text === text)) this.next.push({ key, text, act });
  }
  /** Runs what a key stands for now. What was offered elsewhere, or before a thing was taken up, counts no longer, even for the frame in which it is still to be seen. */
  fire(key: string): boolean {
    const p = this.of?.c.mode === this.mode && this.of.placing.now === this.moving ? this.next.find(x => x.key === key) : undefined;
    p?.act();
    return !!p;
  }

  private show(a: Act): void {
    if (this.back) this.next = [...this.next.slice(0, MOST - 1), this.back];
    else this.next.length = Math.min(this.next.length, MOST);
    const n = this.next,
      l = this.list;
    if (n.length === l.length && n.every((p, i) => p.key === l[i]!.key && p.text === l[i]!.text)) return;
    this.list = n.map(p => ({
      key: p.key,
      text: p.text,
      act: () => {
        this.fire(p.key);
      },
    }));
    a.c.ui().prompts(this.list);
  }

  build(a: Act): void {
    const { c } = a;
    this.next = [];
    this.back = null;
    this.of = a;
    this.mode = c.mode;
    this.moving = a.placing.now;
    if (c.ui().modal || c.mode === 'intro' || c.mode === 'laptop' || a.fading) {
      this.show(a);
      return;
    }
    if (c.busy) {
      // Hands are at work: nothing to offer until they are done, but to give up waiting for a rat.
      const { coming } = a.placing;
      if (coming?.waits) this.add(BACK, 'Leave it where it is', () => (coming.enough = true));
    } else if (a.placing.now) this.place(a);
    else if (c.mode === 'maze') this.maze(a);
    else {
      if (a.carry.holding) this.held(a);
      else if (c.mode === 'lean') this.lean(a);
      else this.walk(a);
    }
    this.show(a);
  }

  private place(a: Act): void {
    const item = a.placing.now!;
    this.add('E', `Put the ${ITEM_NAME[item.kind]} here`, () => a.placeHere());
    this.add('R', 'Turn it', () => a.placing.turn(1));
    this.add('F', 'Take it out', () => a.putAway(item.id));
    this.add(BACK, 'Leave it where it was', () => a.placing.stop());
  }

  private maze(a: Act): void {
    const { c } = a,
      { maze } = a,
      id = maze.runner(),
      other = maze.other();
    if (c.minds().mazeRat) this.add('E', 'Stop the run', () => maze.stop());
    else {
      if (id) this.add('E', `Let ${nameOf(c, id)} run`, () => maze.start(id));
      if (other) this.add('F', `${nameOf(c, other)} instead`, () => maze.choose(other));
    }
    this.add(BACK, 'Stand up', () => c.enter('walk'));
  }

  private held(a: Act): void {
    const { c } = a,
      id = a.carry.holding!,
      n = nameOf(c, id),
      t = c.aim,
      r = c.state.rats[id]!;
    if (t.kind === 'tv' && c.mode !== 'lean') this.tv(a);
    if (c.mode === 'lean') this.add('E', `Set ${n} down in the cage`, () => a.setDown('cage'));
    else if ((t.kind === 'cage' && t.distance < 2.4) || (t.zone === null && a.nearCage()))
      this.add('E', `Put ${n} back in the cage`, () => a.setDown('cage'));
    // (As far as one could pick it up again.)
    else if (t.zone && t.zone !== 'cage' && within(c, t.spot, 0.3)) this.add('E', `Set ${n} down on the ${t.zone}`, () => a.setDown(t.zone!));
    if (!a.carry.shoulder && r.trust >= RIDES - 0.04) this.add('F', `Let ${n} sit on your shoulder`, () => c.start(a.carry.toShoulder()));
    if (c.tool === 'clicker') this.cues(a);
    if (c.mode === 'lean') this.add(BACK, 'Step back', () => c.enter('walk'));
    else if (c.mode === 'sit') this.add(BACK, 'Stand up', () => c.enter('walk'));
    else if (t.kind === 'stool' || (t.kind === 'bed' && !t.zone)) this.add(BACK, `Sit on the ${t.kind}`, () => a.sit(t.kind as 'bed' | 'stool'));
  }

  /** Always there while one trains: it is the one thing that has to happen at the right moment. */
  private click(a: Act): void {
    this.add('Q', 'Click', () => a.click());
  }
  /** The open card has a button for every cue; without it the last cue is repeated from here. */
  private cues(a: Act): void {
    if (a.c.selected) {
      if (!a.c.input.touch) this.add('R', CUE_WORD[a.trick], () => a.cue(a.trick));
      return;
    }
    this.add('R', CUE_WORD[a.trick], () => a.cue(a.trick));
    this.add('F', 'Next cue', () => a.nextTrick());
  }
  private pick(a: Act, id: RatId): void {
    const { c } = a,
      r = c.state.rats[id]!,
      her = r.sex === 'f' ? 'her' : 'him';
    this.add(
      'F',
      c.state.time.bio - r.born < BLIND
        ? `Hold ${r.name} for a moment`
        : r.trust >= EASY
          ? `Pick up ${r.name}`
          : r.trust >= 0.3
            ? `Pick up ${r.name} (still a little shy)`
            : `Pick up ${r.name} (this will frighten ${her})`,
      () => c.start(a.carry.lift(id, false)),
    );
  }

  private lean(a: Act): void {
    const { c } = a,
      open = c.state.housing.doorOpen,
      item = a.chosen(),
      rat = a.about(),
      door = (key: string): void => this.add(key, open ? 'Close the door' : 'Open the door', () => a.toggleDoor());
    this.add(BACK, 'Step back', () => a.stepBack());
    if (c.tool === 'clicker') {
      this.click(a);
      this.cues(a);
      door('E');
      return;
    }
    if (c.tool === 'broom') {
      this.add('E', 'Brush out the cage and lay fresh bedding', () => a.sweep());
      return;
    }
    if (c.tool === 'treat') {
      this.click(a);
      if (open && c.aim.zone === 'cage' && (c.state.economy.stock.treat ?? 0) >= 1) {
        this.add('E', 'Leave the treat here', () => a.leaveTreat());
        door('C');
      } else door('E');
      return;
    }
    if (a.touching.lying) {
      this.add('E', 'Take your hand back', () => a.touching.takeBack());
      // It lies there for whoever dares; the one that is chosen can be picked up all the same.
      if (rat && open) this.pick(a, rat);
    } else if (item && (open || item.kind === 'waterBottle')) {
      const move = `Move the ${ITEM_NAME[item.kind]}`;
      if (item.kind === 'nestBox') {
        this.add('E', item.lid ? 'Close the lid' : 'Lift the lid', () => a.lid(item));
        this.add('R', FILL.nestBox!, () => a.refill(item));
        // A pup or a sleeper one sees in there can be taken out from here.
        if (item.lid && rat) this.pick(a, rat);
        else this.add('F', move, () => a.moveItem(item));
      } else if (FILL[item.kind]) {
        this.add('E', FILL[item.kind]!, () => a.refill(item));
        if (open) this.add('R', move, () => a.moveItem(item));
      } else this.add('E', move, () => a.moveItem(item));
    } else {
      door('E');
      if (open && rat) {
        this.pick(a, rat);
        const den = a.den(rat);
        if (den) this.add('R', 'Look into the nest box', () => a.lid(den));
      }
    }
    if (a.carry.shoulder) this.add('F', `Take ${nameOf(c, a.carry.shoulder)} in your hands`, () => c.start(a.carry.fromShoulder()));
    door('C');
  }

  /** From anywhere, also with a rat in the hands: this is what sofas and shoulders are for. */
  private tv(a: Act): void {
    const { on } = a.c.state.room.tv;
    this.add('E', on ? 'Next channel' : 'Turn the TV on', () => a.tv(on ? 1 : 0));
    if (!on) return;
    this.add('R', 'Last channel', () => a.tv(-1));
    this.add('F', 'Turn the TV off', () => a.tv(null));
  }

  private walk(a: Act): void {
    const { c } = a,
      t = c.aim,
      sit = c.mode === 'sit',
      out = a.carry.roaming();
    /** Somebody close enough to be trained. */
    let near = !!a.carry.shoulder;
    const id = t.kind === 'rat' && t.rat && c.state.rats[t.rat]?.where !== 'cage' ? t.rat : null;
    if (a.touching.lying) {
      this.add('E', 'Take your hand back', () => a.touching.takeBack());
      if (id && within(c, t.point, 0.3)) this.pick(a, id);
    } else if (id) {
      const { where } = c.state.rats[id]!;
      if (where === 'floor' && !c.bend && !a.crouched && !sit) this.add('C', `Crouch down to ${nameOf(c, id)}`, () => a.crouch(true));
      if (within(c, t.point, 0.3)) {
        if (c.tool === 'hand' || c.tool === 'broom') this.pick(a, id);
        else near = true;
      }
    } else if (t.kind === 'cage' || t.kind === 'door' || t.kind === 'rat') this.add('E', 'Lean in to the cage', () => c.enter('lean'));
    else if (t.kind === 'laptop') this.add('E', 'Sit down at the laptop', () => c.enter('laptop'));
    else if (t.kind === 'lamp') this.add('E', lampText(c, t.lamp!), () => a.switchLamp(t.lamp!));
    else if (t.kind === 'tv') this.tv(a);
    else if (t.kind === 'curtains') this.add('E', c.state.room.curtains > 0.5 ? 'Draw the curtains' : 'Open the curtains', () => a.drapes());
    else if (t.kind === 'maze' || (t.kind === 'item' && t.item?.zone === 'maze'))
      this.add('E', c.state.items.some(i => isMaze(i.kind)) ? 'Look at the maze from above' : 'Lay out the maze here', () => c.enter('maze'));
    else if (!sit && (t.kind === 'bed' || t.kind === 'stool')) {
      const s = t.kind;
      this.add('E', `Sit on the ${s}`, () => a.sit(s));
    }
    // Standing before the cage it is always one step away, wherever exactly one looks.
    else if (!sit && a.beforeCage()) this.add('E', 'Lean in to the cage', () => c.enter('lean'));
    if (sit) this.add(BACK, 'Stand up', () => c.enter('walk'));
    const training = c.tool === 'clicker' || c.tool === 'treat',
      chosen = c.selected ? c.state.rats[c.selected]?.where : undefined;
    if (training && (near || (out && chosen && chosen !== 'cage'))) {
      this.click(a);
      if (c.tool === 'clicker') this.cues(a);
    }
    if (a.carry.shoulder) this.add('F', `Take ${nameOf(c, a.carry.shoulder)} in your hands`, () => c.start(a.carry.fromShoulder()));
    const low = a.crouched || sit ? null : a.atYourFeet();
    if (low) this.add('C', `Crouch down to ${nameOf(c, low)}`, () => a.crouch(true));
    if (a.crouched && !sit) this.add('C', 'Stand up', () => a.crouch(false));
    if (out && !(t.kind === 'rat')) this.add('H', out > 1 ? 'Bring everyone home' : 'Bring your rat home', () => a.home());
  }
}
