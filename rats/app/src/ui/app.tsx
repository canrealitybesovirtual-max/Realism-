/** The whole interface as one tree. `ui.ts` owns the changing values and asks for a new pass when one of them moves. */
import type { Prompt, RatId, ToolId } from '../core/types';
import type { AppCtx, Ask } from './ctx';
import { Ctx } from './ctx';
import { AskDialog, MomentDialog, type Moment } from './dialogs';
import { Hud, Notices, type Notice } from './hud';
import { Laptop } from './laptop';
import type { Place } from './nav';
import { RatPanel } from './ratPanel';

export interface View {
  touch: boolean; narrow: boolean; started: boolean;
  laptop: boolean; place: Place | null; rat: RatId | null;
  tool: ToolId; dot: boolean;
  prompts: readonly Prompt[]; notices: readonly Notice[]; hint: string | null;
  ask: Ask | null; moment: Moment | null;
}
export interface Actions {
  go(p: Place | null): void; closeRat(): void; vet(id: RatId): void; setTool(t: ToolId): void; closeHint(): void; dropNotice(id: number): void;
  closeAsk(): void; closeMoment(): void; dock(px: number, full: boolean): void; laptopEl(el: HTMLElement | null): void;
}

export function App({ v, a, ctx }: { v: View; a: Actions; ctx: AppCtx }) {
  return (
    <Ctx.Provider value={ctx}>
      {v.started && !v.laptop && (
        <div class="dusk layer">
          {v.dot && <i class="dot" />}
          <Hud notices={v.notices} prompts={v.prompts} tool={v.tool} touch={v.touch} hint={v.hint} panel={v.rat !== null && !v.narrow} setTool={a.setTool} closeHint={a.closeHint} dropNotice={a.dropNotice} />
          {v.rat && <RatPanel key="rat" id={v.rat} sheet={v.narrow} onClose={a.closeRat} onVet={() => a.vet(v.rat!)} onDock={a.dock} />}
        </div>
      )}
      {v.laptop && (
        <div class="laptop day" ref={a.laptopEl}>
          <Laptop nav={{ at: v.place, go: a.go }} />
          <Notices list={v.notices} drop={a.dropNotice} />
        </div>
      )}
      {v.ask ? <AskDialog key={v.ask.title} ask={v.ask} onClose={a.closeAsk} /> : v.moment && <MomentDialog key={v.moment.kind === 'birth' ? v.moment.ids[0] : v.moment.id} m={v.moment} onClose={a.closeMoment} onSee={() => { a.closeMoment(); a.go({ app: 'breeding', page: 'young' }); }} />}
    </Ctx.Provider>
  );
}
