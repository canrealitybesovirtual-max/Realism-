import { createContext } from 'preact';
import { useContext } from 'preact/hooks';

export const APPS = ['adopt', 'supplies', 'rats', 'breeding', 'training', 'homes', 'settings'] as const;
export type AppId = (typeof APPS)[number];
export const APP_NAME: Record<AppId, string> = {
  adopt: 'Adopt',
  supplies: 'Supplies',
  rats: 'My rats',
  breeding: 'Breeding',
  training: 'Training',
  homes: 'Homes and shows',
  settings: 'Settings',
};
/** Where the laptop is: a program, a page in it, and what the page is about. null = the desktop. */
export interface Place {
  app: AppId;
  page?: string;
  id?: string;
}
export interface Nav {
  at: Place | null;
  go(p: Place | null): void;
}
export const NavCtx = createContext<Nav>(null as unknown as Nav);
export const useNav = () => useContext(NavCtx);
