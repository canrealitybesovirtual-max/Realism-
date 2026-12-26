import { Vector3 } from 'three';
import type { GameState } from '../src/core/types';
import type { Agent, Script } from '../src/mind/agent';
import { Around } from '../src/rig/anim/around';
import { Doll } from './bodykit';
import { at, clear, house, STEP, type House } from './mindkit';

/** Where a rat is put, and which way it faces (yaw). */
export interface Spot {
  x: number;
  y?: number;
  z: number;
  yaw?: number;
}
export interface Actor {
  a: Agent;
  doll: Doll;
}
/** One frame: seconds since the start, and everybody on the stage. */
export type Look = (t: number, who: Actor[], h: House) => void;
/**
 * Rats that do as they are told in the real cage, drawn frame by frame: each gets a spot and a script and nothing distracts it.
 * (One without a script sits there and has time for the others.)
 * Runs until every script is through, at most `most` seconds. `room` changes the furniture first.
 */
export function play(
  cast: { spot: Spot; does?: (a: Agent, others: Agent[]) => Script; days?: number }[],
  look: Look,
  most = 30,
  seed = 5,
  room?: (s: GameState) => void,
): House {
  const h = house(seed, room);
  clear(h.s);
  at(h.s, 20);
  const rats = cast.map((c, i) => h.add(i % 2 ? 'm' : 'f', c.days ?? 150 + 40 * i, { trust: 0.7 }));
  h.run(2 * STEP);
  const agents = (h.minds as unknown as { hub: { agents: Map<string, Agent> } }).hub.agents,
    around = new Around(h.s, h.w),
    who = rats.map((r, i) => {
      const a = agents.get(r.id)!;
      a.rt.around = around;
      return { a, doll: new Doll(a.rt.morph, 7 + 13 * i, a.rt) };
    });
  let busy = cast.filter(c => c.does).length;
  cast.forEach(({ spot, does }, i) => {
    const { a } = who[i]!,
      yaw = spot.yaw ?? 0;
    a.place(new Vector3(spot.x, spot.y ?? 0.824, spot.z));
    a.body.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
    a.body.prevFwd.copy(a.body.fwd);
    if (!does) {
      a.romp = 1;
      a.begin('waits', 0, a.pose('idle', 1e6));
      return;
    }
    a.begin(
      'told',
      3,
      (function* (): Script {
        yield* a.pose('idle', 0.5);
        yield* does(
          a,
          who.filter((_, k) => k !== i).map(w => w.a),
        );
        busy--;
        a.set('idle');
        yield () => false;
      })(),
    );
  });
  for (let t = 0; t < most && busy; t += STEP) {
    h.run(STEP);
    for (const w of who) {
      const p = w.a.act.partner;
      w.doll.tick(p ? (who.find(o => o.a.id === p)?.doll.view ?? null) : null);
      w.doll.root.updateMatrixWorld(true);
    }
    if (t >= 0.5) look(t - 0.5, who, h);
  }
  return h;
}
/** Where a joint is in the world. */
export const joint = (d: Doll, name: string, out = new Vector3()): Vector3 => out.setFromMatrixPosition(d.bones[name]!.matrixWorld);
