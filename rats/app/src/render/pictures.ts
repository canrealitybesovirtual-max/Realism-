import { Texture } from 'three';

/** How to get what textures hold once more, for a graphics context that was lost and came back: gone with the texture. */
const ways = new Map<Texture, () => Promise<unknown>>();
let back: Promise<unknown> = Promise.resolve();

/** By `fetch`, like everything else, so that a broken connection is tried again (core/net.ts); an `<img>` would simply fail. */
export async function fetched(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.blob();
}
export const decoded = (file: Blob, how: ImageBitmapOptions = {}): Promise<ImageBitmap> =>
  createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...how });

/** Decoded, a picture takes ten to sixty times the room of its file, and nobody reads it again once it is on the graphics chip. */
export function show(t: Texture, image: ImageBitmap): void {
  t.image = image;
  t.onUpdate = () => {
    image.close();
    t.onUpdate = null;
  };
  t.needsUpdate = true;
}

/** A picture as a texture, of which only the file is kept. `from`: that file, or where it is. */
export async function picture(from: string | Blob, how: ImageBitmapOptions = {}): Promise<Texture> {
  const file = typeof from === 'string' ? await fetched(from) : from,
    t = new Texture(),
    decode = async (): Promise<void> => show(t, await decoded(file, how));
  t.flipY = false;
  await decode();
  ways.set(t, decode);
  t.addEventListener('dispose', () => ways.delete(t));
  return t;
}

/** Two that are of use only together: when one does not come the other goes too. */
export function both(...two: [Promise<Texture>, Promise<Texture>]): Promise<readonly [Texture, Texture]> {
  const all = Promise.all(two),
    drop = (t: Texture): void => t.dispose();
  all.catch(() => two.forEach(p => void p.then(drop, () => undefined)));
  return all;
}

/** Textures made of numbers (packed ones, reliefs): once on the graphics chip the numbers go, and `make` gives the same textures anew. */
export function remade(list: readonly Texture[], make: () => Promise<readonly Texture[]>): void {
  const letGo = (t: Texture): void => {
    t.onUpdate = () => {
      t.mipmaps = [];
      (t.image as { data?: unknown }).data = null;
      t.onUpdate = null;
    };
  };
  list.forEach(letGo);
  ways.set(list[0], async () => {
    (await make()).forEach(({ image, mipmaps }, i) => {
      const t = list[i];
      t.image = image;
      t.mipmaps = mipmaps;
      t.needsUpdate = true;
      letGo(t);
    });
  });
}

/** The graphics context was lost, and with it what every texture held. */
export const getBack = (): Promise<unknown> => (back = Promise.all([...ways.values()].map(f => f())));
/** Resolves when no texture waits for its contents. */
export const allThere = (): Promise<unknown> => back;
