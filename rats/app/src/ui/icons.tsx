import type { AlertKind } from '../core/types';

/** Line icons drawn on a 24 grid, one stroke weight, so the whole interface reads as one hand. */
const P = {
  // time
  pause: 'M9 6v12M15 6v12',
  play: 'M8.5 6.2v11.6l9-5.8z',
  // tools
  hand: 'M8.2 12.4V6.3a1.4 1.4 0 0 1 2.8 0v4.6M11 10.6V4.9a1.4 1.4 0 0 1 2.8 0v5.7M13.8 10.8V6.1a1.4 1.4 0 0 1 2.8 0v6.2M16.6 11.2V9a1.3 1.3 0 0 1 2.6 0v5.2c0 3.8-2.4 6.3-6 6.3-2.7 0-4.3-1-5.6-3.1l-2.9-4.6a1.4 1.4 0 0 1 2.3-1.6l1.2 1.5',
  treat: 'M12 4.2c3.9 3 6 6.2 6 9.4a6 6 0 0 1-12 0c0-3.2 2.1-6.4 6-9.4zM12 9v7M9.6 11.6v3.4M14.4 11.6v3.4',
  clicker: 'M7.5 4.5h9a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3h-9a3 3 0 0 1-3-3v-9a3 3 0 0 1 3-3zM12 15.4a3.4 3.4 0 1 0 0-6.8 3.4 3.4 0 0 0 0 6.8z',
  broom: 'M19.2 4.8 12.4 11.6M9.6 10.2l4.2 4.2M9.6 10.2c-1.6 1.3-3.4 1.8-5.4 1.9.3 3.9 3.8 7.4 7.7 7.7.1-2 .6-3.8 1.9-5.4M7 12.6l4.4 4.4',
  // apps
  adopt:
    'M5.4 10.6a3 3 0 1 1 3.9-3.8c.8-.3 1.7-.5 2.7-.5s1.9.2 2.7.5a3 3 0 1 1 3.9 3.8c.3.8.4 1.6.4 2.4 0 3.4-3.2 6.7-7 6.7s-7-3.3-7-6.7c0-.8.1-1.6.4-2.4zM9.5 12.3v.9M14.5 12.3v.9M11 16.3l1 .8 1-.8',
  supplies: 'M5.6 8.5h12.8l.9 9.6a1.7 1.7 0 0 1-1.7 1.9H6.4a1.7 1.7 0 0 1-1.7-1.9zM8.8 11V7.4a3.2 3.2 0 0 1 6.4 0V11',
  rats: 'M5 4.5h11.5a2.5 2.5 0 0 1 2.5 2.5v12.5H7a2 2 0 0 1-2-2zM5 17.5a2 2 0 0 1 2-2h12M9 8.5h6M9 11.5h4',
  breeding: 'M9 15.5a4.7 4.7 0 1 1 0-9.4 4.7 4.7 0 0 1 0 9.4zM15 17.9a4.7 4.7 0 1 1 0-9.4 4.7 4.7 0 0 1 0 9.4z',
  training: 'M4.5 4.5h15v15h-15zM4.5 9.5h5v5M14.5 4.5v5h-1.5M9.5 19.5v-1.5M14.5 14.5v5M14.5 14.5h2',
  homes: 'M4.5 11 12 4.8l7.5 6.2M6.5 9.5v10h11v-10M10 19.5v-4.7h4v4.7',
  settings: 'M4.5 7.5h8M16.5 7.5h3M4.5 16.5h3M11.5 16.5h8M14.5 9.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM9.5 18.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  silent: 'M4.5 9.8h3l4.2-3.6v11.6l-4.2-3.6h-3zM15.2 9.8l4.4 4.4M19.6 9.8l-4.4 4.4',
  // general
  close: 'M6.5 6.5l11 11M17.5 6.5l-11 11',
  back: 'M14.5 5.5 8 12l6.5 6.5',
  next: 'M9.5 5.5 16 12l-6.5 6.5',
  down: 'M5.5 9.5 12 16l6.5-6.5',
  up: 'M5.5 14.5 12 8l6.5 6.5',
  edit: 'M5 19l.8-3.6L15.6 5.6a1.7 1.7 0 0 1 2.4 0l.4.4a1.7 1.7 0 0 1 0 2.4L8.6 18.2zM14 7.2l2.8 2.8',
  check: 'M5.5 12.5l4.2 4.2 8.8-9.4',
  plus: 'M12 5.5v13M5.5 12h13',
  minus: 'M5.5 12h13',
  rotate: 'M18.5 12a6.5 6.5 0 1 1-2.1-4.8M18.7 4.3v3.9h-3.9',
  box: 'M4.5 8.5 12 4.7l7.5 3.8v7L12 19.3l-7.5-3.8zM4.5 8.5 12 12.3l7.5-3.8M12 12.3v7',
  refill: 'M12 4.5c3 3.7 4.6 6.4 4.6 8.9a4.6 4.6 0 0 1-9.2 0c0-2.5 1.6-5.2 4.6-8.9z',
  vet: 'M10 4.8h4v5.2h5.2v4H14v5.2h-4V14H4.8v-4H10z',
  warn: 'M12 5 20 19H4zM12 10.5v4M12 16.7v.1',
  bell: 'M6.5 16.5c1-1.1 1.3-2.5 1.3-4.7a4.2 4.2 0 0 1 8.4 0c0 2.2.3 3.6 1.3 4.7zM10.5 19h3',
  leaf: 'M6 18.5C5 11 9 5.5 18.5 5.5 18.5 15 13 19 6 18.5zM6 18.5 13 11',
  medal: 'M12 19.5a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM9.3 10.2 6.5 4.5h11l-2.8 5.7M12 12.7v3.6',
  female: 'M12 13.5a4.5 4.5 0 1 0 0-9 4.5 4.5 0 0 0 0 9zM12 13.5v6.5M9 17h6',
  male: 'M10 19a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM13.6 10.4 19 5M14.5 5H19v4.5',
  heart: 'M12 19s-7-4.2-7-9.3A3.7 3.7 0 0 1 12 7.6a3.7 3.7 0 0 1 7 2.1C19 14.8 12 19 12 19z',
  walls: 'M5 5h14v14H5zM5 12h7M12 12v7M12 5v3',
  desktop: 'M5.5 5.5h5v5h-5zM13.5 5.5h5v5h-5zM5.5 13.5h5v5h-5zM13.5 13.5h5v5h-5z',
  laptop: 'M6.2 6h11.6a.9.9 0 0 1 .9.9v8.1H5.3V6.9a.9.9 0 0 1 .9-.9zM3.4 18.2h17.2',
  power: 'M8 6.9a7 7 0 1 0 8 0M12 4.5V12',
};
export type IconName = keyof typeof P;

export function Icon({ name, size = 22 }: { name: IconName; size?: number }) {
  return (
    <svg
      class="icon"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.6"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path d={P[name]} />
    </svg>
  );
}

export const ALERT_ICON: Record<AlertKind, IconName> = {
  info: 'bell',
  care: 'refill',
  birth: 'heart',
  death: 'leaf',
  health: 'vet',
  social: 'breeding',
  money: 'homes',
  training: 'clicker',
};
