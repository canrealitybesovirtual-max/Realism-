import { Texture } from 'three';

/** How to decode every picture again: gone with its texture. */
const files = new Map<Texture, () => Promise<void>>();

const decoded = (file: Blob, how: ImageBitmapOptions): Promise<ImageBitmap> =>
  createImageBitmap(file, { premultiplyAlpha: 'none', colorSpaceConversion: 'none', ...how });

/** By `fetch`, like everything else, so that a broken connection is tried again (core/net.ts); an `<img>` would simply fail. */
async function fetched(url: string): Promise<Blob> {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r.blob();
}

/** Only the pixels: whoever asks closes them. */
export const bitmap = async (url: string): Promise<ImageBitmap> => decoded(await fetched(url), {});

/**
 * A picture as a texture. Decoded it takes ten to sixty times the room of its file, so once it is on the graphics chip only the file is
 * kept, for a graphics context that is lost and comes back.
 */
export async function picture(url: string, how: ImageBitmapOptions = {}): Promise<Texture> {
  const file = await fetched(url),
    t = new Texture(),
    decode = async (): Promise<void> => {
      const image = await decoded(file, how);
      t.image = image;
      t.onUpdate = () => {
        image.close();
        t.onUpdate = null;
      };
      t.needsUpdate = true;
    };
  t.flipY = false;
  await decode();
  files.set(t, decode);
  t.addEventListener('dispose', () => files.delete(t));
  return t;
}

/** The graphics context was lost, and with it what every texture held. */
export const decodeAgain = async (): Promise<void> => void (await Promise.all([...files.values()].map(f => f())));
