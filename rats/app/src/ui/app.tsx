/** The whole interface as one tree. `ui.ts` owns the changing values and asks for a new pass when one of them moves. */
import type { PlayerMode, Prompt, RatId, ToolId } from '../core/types';
import type { AppCtx, Ask } from './ctx';
import { Ctx } from './ctx';
import { AskDialog, MomentDialog, type Moment } from './dialogs';
import { Hud, type Notice, type Pop } from './hud';
import { Laptop } from './laptop';
import type { MazeTale } from './mazeTale';
import type { Place } from './nav';
import { RatPanel, type CardState } from './ratPanel';

export interface View {
  touch: boolean;
  /** a phone in any position, or a window as small as one */ small: boolean;
  /** upright and narrow */ narrow: boolean;
  /** a phone on its side: hardly any height */ low: boolean;
  mode: PlayerMode;
  /** what hangs open under the clock */ pop: Pop;
  /** the maze: who runs, for how many seconds, and which run the card is turned to */
  maze: { running: RatId | null; since: number; at: number | null; tale: MazeTale };
  started: boolean;
  laptop: boolean;
  place: Place | null;
  rat: RatId | null;
  /** its card is open in full, where it begins as a strip */ card: boolean;
  tool: ToolId;
  dot: boolean;
  prompts: readonly Prompt[];
  notices: readonly Notice[];
  hint: string | null;
  ask: Ask | null;
  moment: Moment | null;
}
export interface Actions {
  go(p: Place | null): void;
  closeRat(): void;
  openCard(open: boolean): void;
  /** Walks over to the laptop and opens it there. */ visit(p: Place | null): void;
  setTool(t: ToolId): void;
  setPop(p: Pop): void;
  pickRun(k: number | null): void;
  closeHint(): void;
  dropNotice(id: number): void;
  closeAsk(): void;
  closeMoment(): void;
  dock(px: number, state: CardState): void;
  laptopEl(el: HTMLElement | null): void;
}

export function App({ v, a, ctx }: { v: View; a: Actions; ctx: AppCtx }) {
  return (
    <Ctx.Provider value={ctx}>
      {v.started && !v.laptop && (
        <div class="dusk layer">
          {v.dot && <i class="dot" />}
          <Hud
            notices={v.notices}
            prompts={v.prompts}
            tool={v.tool}
            touch={v.touch}
            small={v.small || v.touch}
            narrow={v.narrow}
            low={v.low}
            mode={v.mode}
            pop={v.pop}
            maze={v.maze}
            hint={v.hint}
            setTool={a.setTool}
            setPop={a.setPop}
            pickRun={a.pickRun}
            visit={a.visit}
            closeHint={a.closeHint}
            dropNotice={a.dropNotice}
          />
          {v.rat && (
            <RatPanel
              key="rat"
              id={v.rat}
              form={v.narrow ? 'sheet' : 'side'}
              small={v.small}
              mode={v.mode}
              open={v.card}
              onOpen={a.openCard}
              onClose={a.closeRat}
              onVet={() => a.visit({ app: 'supplies', page: 'vet', id: v.rat! })}
              onPage={() => a.visit({ app: 'rats', id: v.rat! })}
              onDock={a.dock}
            />
          )}
        </div>
      )}
      {v.laptop && (
        <div class="laptop day" ref={a.laptopEl}>
          <Laptop nav={{ at: v.place, go: a.go }} news={v.notices} drop={a.dropNotice} />
        </div>
      )}
      {v.ask ? (
        <AskDialog key={v.ask.title} ask={v.ask} onClose={a.closeAsk} />
      ) : (
        v.moment && (
          <MomentDialog
            key={v.moment.kind === 'birth' ? v.moment.ids[0] : v.moment.kind === 'death' ? v.moment.id : 'away'}
            m={v.moment}
            onClose={a.closeMoment}
            onSee={() => {
              a.closeMoment();
              if (v.laptop) a.go({ app: 'breeding', page: 'young' });
              else a.visit({ app: 'breeding', page: 'young' });
            }}
          />
        )
      )}
    </Ctx.Provider>
  );
}
