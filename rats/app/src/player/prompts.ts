/** The few things one can do right now, in plain words. Built a few times a second; keys and buttons always run the present list, never an old one. */
import { TRICKS, type ItemKind, type Prompt, type RatId, type TrickId } from '../core/types';
import type { Act } from './player';
import { within } from './touching';
import { EASY, RIDES } from './carrying';
import { lampText } from './chores';
import { nameOf } from './ctx';
import { ITEM_NAME } from './placing';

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

export class Prompts {
  private list: Prompt[] = [];
  private next: { key: string; text: string; act: () => void }[] = [];
  private add(key: string, text: string, act: () => void): void {
    if (this.next.length < 4 && !this.next.some(p => p.key === key)) this.next.push({ key, text, act });
  }
  /** Runs what a key stands for now. */
  fire(key: string): boolean {
    const p = this.next.find(x => x.key === key);
    p?.act();
    return !!p;
  }
  clear(a: Act): void {
    this.next = [];
    this.show(a);
  }

  private show(a: Act): void {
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
    if (c.ui().modal || c.mode === 'intro' || c.mode === 'laptop' || a.fading) {
      this.show(a);
      return;
    }
    if (a.placing.now) this.place(a);
    else if (c.busy) {
      /* hands are at work: nothing to offer until they are done */
    } else if (c.mode === 'maze') this.maze(a);
    else {
      if (a.carry.holding) this.held(a);
      else if (c.mode === 'lean') this.lean(a);
      else this.walk(a);
    }
    this.show(a);
  }

  private place(a: Act): void {
    const n = a.placing.now!,
      zone = n.zone === 'maze' ? 'maze' : 'cage';
    this.add('E', `Put the ${ITEM_NAME[n.kind]} here`, () => a.placeHere());
    this.add('R', 'Turn it', () => a.placing.turn(1));
    if (n.item) this.add('F', 'Take it out', () => a.putAway(n.item!.id));
    this.add('X', n.item ? 'Leave it where it was' : `Not in the ${zone} after all`, () => a.placing.stop());
  }

  private maze(a: Act): void {
    const { c } = a,
      id = a.maze.runner();
    if (c.minds().mazeRat) this.add('E', 'Stop the run', () => a.maze.stop());
    else if (id) this.add('E', `Let ${nameOf(c, id)} run the maze`, () => a.maze.start(id));
    if (c.state.maze.runs.length) this.add('R', a.maze.showing ? 'Hide the earlier runs' : 'Show the earlier runs', () => a.maze.toggleRuns());
    this.add('X', 'Stand up', () => c.enter('walk'));
  }

  private held(a: Act): void {
    const { c } = a,
      id = a.carry.holding!,
      n = nameOf(c, id),
      t = c.aim,
      r = c.state.rats[id]!;
    if (c.mode === 'lean') this.add('E', `Set ${n} down in the cage`, () => a.setDown('cage'));
    else if (t.kind === 'cage' || (t.zone === null && a.nearCage())) this.add('E', `Put ${n} back in the cage`, () => a.setDown('cage'));
    else if (t.zone && t.zone !== 'cage' && t.distance < 2.6 && c.aim.spot.distanceTo(c.stage.camera.position) < 2.1)
      this.add('E', `Set ${n} down on the ${t.zone}`, () => a.setDown(t.zone!));
    if (!a.carry.shoulder && r.trust >= RIDES - 0.04) this.add('F', `Let ${n} sit on your shoulder`, () => c.start(a.carry.toShoulder()));
    if (c.tool === 'clicker') this.cues(a);
    if (c.mode === 'lean') this.add('X', 'Step back', () => c.enter('walk'));
    else if (c.mode === 'sit') this.add('X', 'Stand up', () => c.enter('walk'));
    else if (t.kind === 'stool' || (t.kind === 'bed' && !t.zone)) this.add('X', `Sit on the ${t.kind}`, () => a.sit(t.kind as 'bed' | 'stool'));
  }

  private cues(a: Act): void {
    this.add('R', CUE_WORD[a.trick], () => a.cue(a.trick));
    this.add('F', 'Next cue', () => a.nextTrick());
  }
  private pick(a: Act, id: RatId): void {
    const { c } = a,
      r = c.state.rats[id]!;
    this.add(
      'F',
      r.trust >= EASY
        ? `Pick up ${r.name}`
        : r.trust >= 0.3
          ? `Pick up ${r.name} (still a little shy)`
          : `Pick up ${r.name} (this will frighten ${r.sex === 'f' ? 'her' : 'him'})`,
      () => c.start(a.carry.lift(id, false)),
    );
  }

  private lean(a: Act): void {
    const { c } = a,
      open = c.state.housing.doorOpen,
      item = a.chosen(),
      rat = c.aim.rat ?? (c.selected && c.state.rats[c.selected]?.where === 'cage' ? c.selected : null);
    if (c.tool === 'clicker') {
      this.cues(a);
      this.add('E', open ? 'Close the door' : 'Open the door', () => a.toggleDoor());
      this.add('X', 'Step back', () => c.enter('walk'));
      return;
    }
    if (c.tool === 'broom') {
      this.add('E', 'Brush out the cage and lay fresh bedding', () => a.sweep());
      this.add('X', 'Step back', () => c.enter('walk'));
      return;
    }
    if (a.touching.lying) this.add('E', 'Take your hand back', () => a.touching.takeBack());
    else if (!open) {
      if (item?.kind === 'waterBottle') this.add('E', FILL.waterBottle!, () => a.refill(item));
      else this.add('E', 'Open the door', () => a.toggleDoor());
    } else if (item) {
      if (FILL[item.kind]) {
        this.add('E', FILL[item.kind]!, () => a.refill(item));
        this.add('R', `Move the ${ITEM_NAME[item.kind]}`, () => a.moveItem(item));
      } else this.add('E', `Move the ${ITEM_NAME[item.kind]}`, () => a.moveItem(item));
    } else if (c.tool === 'treat' && c.aim.zone === 'cage' && (c.state.economy.stock.treat ?? 0) >= 1)
      this.add('E', 'Leave the treat here', () => a.leaveTreat());
    else this.add('E', 'Close the door', () => a.toggleDoor());
    if (open && rat && !item && c.tool === 'hand') this.pick(a, rat);
    if (a.carry.shoulder) this.add('F', `Take ${nameOf(c, a.carry.shoulder)} in your hands`, () => c.start(a.carry.fromShoulder()));
    if (open) this.add('C', 'Close the door', () => a.toggleDoor());
    this.add('X', 'Step back', () => c.enter('walk'));
    // On a narrow list the door may already be there as E.
    if (this.next.filter(p => p.text === 'Close the door').length > 1)
      this.next = this.next.filter(p => !(p.key === 'C' && p.text === 'Close the door'));
  }

  private walk(a: Act): void {
    const { c } = a,
      t = c.aim,
      sit = c.mode === 'sit',
      out = a.carry.roaming();
    if (t.kind === 'rat' && t.rat && c.state.rats[t.rat]?.where !== 'cage') {
      const id = t.rat,
        where = c.state.rats[id]!.where;
      if (where === 'floor' && !c.bend && !a.crouched && !sit) this.add('C', `Crouch down to ${nameOf(c, id)}`, () => a.crouch(true));
      if (within(c, t.point, 0.3)) {
        if (c.tool === 'clicker') this.cues(a);
        else this.pick(a, id);
      }
    } else if (t.kind === 'cage' || t.kind === 'door' || t.kind === 'rat') this.add('E', 'Lean in to the cage', () => c.enter('lean'));
    else if (t.kind === 'laptop') this.add('E', 'Sit down at the laptop', () => c.enter('laptop'));
    else if (t.kind === 'lamp') this.add('E', lampText(c, t.lamp!), () => a.switchLamp(t.lamp!));
    else if (t.kind === 'curtains') this.add('E', c.state.room.curtains > 0.5 ? 'Draw the curtains' : 'Open the curtains', () => a.drapes());
    else if (t.kind === 'maze' || (t.kind === 'item' && t.item?.zone === 'maze')) this.add('E', 'Look at the maze from above', () => c.enter('maze'));
    else if (!sit && (t.kind === 'bed' || t.kind === 'stool')) {
      const s = t.kind;
      this.add('E', `Sit on the ${s}`, () => a.sit(s));
    }
    // Standing before the cage it is always one step away, wherever exactly one looks.
    else if (!sit && a.beforeCage()) this.add('E', 'Lean in to the cage', () => c.enter('lean'));
    if (sit) this.add('X', 'Stand up', () => c.enter('walk'));
    if (a.carry.shoulder) this.add('F', `Take ${nameOf(c, a.carry.shoulder)} in your hands`, () => c.start(a.carry.fromShoulder()));
    if (c.tool === 'clicker') this.cues(a);
    const low = a.crouched || sit ? null : a.atYourFeet();
    if (low) this.add('C', `Crouch down to ${nameOf(c, low)}`, () => a.crouch(true));
    if (a.crouched && !sit) this.add('C', 'Stand up', () => a.crouch(false));
    if (out && !(t.kind === 'rat')) this.add('H', out > 1 ? 'Bring everyone home' : 'Bring your rat home', () => a.home());
  }
}
