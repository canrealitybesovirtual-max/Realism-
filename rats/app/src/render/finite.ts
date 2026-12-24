/**
 * Light, exposure and focus glide from one frame to the next, so a single value that is not a number would stay in them, and the picture black,
 * until the page is loaded again. Everything that enters such a memory comes through here: a bad value is left out, and named once in the console.
 */
const told = new Set<string>();

/** Are they all numbers one can go on with? `what` says where they came from. */
export function sound(what: string, a: number, b = 0, c = 0, d = 0): boolean {
  // Infinity times nothing, and anything with a hole in it, is not a number.
  if (Number.isFinite(a + b + c + d)) return true;
  if (!told.has(what)) {
    told.add(what);
    console.warn(`Not a number: ${what} (${a}, ${b}, ${c}, ${d})`);
  }
  return false;
}
