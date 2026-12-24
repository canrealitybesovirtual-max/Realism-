import { createContext } from 'preact';
import { useContext } from 'preact/hooks';
import type { AlertKind, Bus, Commands, GameState, Minds, Player, Rat, RatId } from '../core/types';
import type { Tries } from './tries';

export interface UiOptions {
  root: HTMLElement;
  bus: Bus;
  commands: Commands;
  getState: () => GameState;
  /** Studio portrait (data URL), cached by the caller. Listings are not in state yet, so whole rats are accepted too. */
  portrait(id: RatId | Rat, size: number): Promise<string>;
  player: () => Player;
  minds: () => Minds;
  /** Raw save text to hand to the player as a file. */
  onExport(): string;
  /** null when the save was taken over, else a plain sentence saying why not. */
  onImport(text: string): Promise<string | null>;
  onNewGame(): void;
}

export interface AppCtx extends UiOptions {
  /** Fingers rather than a mouse: no key names, and Tap instead of Click. */ readonly touch: boolean;
  /** How far each rat went at its last cues. */ readonly tries: Tries;
  /** Ask for a new pass after changing something directly. */
  live: { bump(): void };
  /** Run a command: shows the reason when it could not be done, says `done` when it was. Returns true on success. */
  run(result: string | null, done?: string): boolean;
  toast(text: string, kind?: AlertKind): void;
  ask(d: Ask): void;
  openRat(id: RatId): void;
  closeLaptop(): void;
}
export interface Ask {
  title: string;
  body: string;
  yes: string;
  no?: string;
  danger?: boolean;
  onYes: () => void;
  /** A second way to go on, between the two. */
  other?: { text: string; act: () => void };
}

export const Ctx = createContext<AppCtx>(null as unknown as AppCtx);
export const useApp = () => useContext(Ctx);
