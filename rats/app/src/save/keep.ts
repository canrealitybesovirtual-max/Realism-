/** How long the browser keeps what the game writes down, and asking it to keep it for good. */

/**
 * Safari, and every browser on an iPhone or iPad, deletes what a page has stored after a week of browsing without a visit
 * (webkit.org/tracking-prevention). Only a game on the Home Screen or in the Dock is left alone.
 */
export function forgets(): boolean {
  const { userAgent: ua } = navigator,
    apple = /AppleWebKit/.test(ua) && !/Chrome|Chromium|Android/.test(ua);
  return apple && !(navigator as { standalone?: boolean }).standalone && !matchMedia('(display-mode: standalone)').matches;
}

/** Asks for storage that is not cleared when the device runs short of room. Firefox puts a question to the player, so there it waits for a press. */
export async function keep(pressed = false): Promise<void> {
  const s = navigator.storage;
  if (!s?.persist || (!pressed && /Firefox/.test(navigator.userAgent))) return;
  if (!(await s.persisted())) await s.persist();
}
