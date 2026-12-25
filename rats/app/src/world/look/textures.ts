import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, type Texture } from 'three';
import type { Housing } from '../../core/types';
import { both, decoded, fetched, picture, remade } from '../../render/pictures';

export type Litter = Exclude<Housing['bedding'], 'none'>;
const NAMES = ['wood_c', 'wood_n', 'fleece_c', 'fleece_n', 'card_c', 'card_n', 'soil_c', 'soil_n'] as const;
/** Height pictures of what a surface looks like from a hand's breadth away. */
const RELIEFS = ['wood_d', 'fleece_d', 'card_d'] as const;

export type Textures = Record<(typeof NAMES)[number] | (typeof RELIEFS)[number], Texture> & {
  /** Colour and normal tile of a bedding kind, fetched when first needed. */
  litter(kind: Litter): Promise<readonly [Texture, Texture]>;
  /** Sixteen single lumps of paper bedding, mapped from the crown: colour with the distance from the middle in alpha; normal. */
  lumps(): Promise<readonly [Texture, Texture]>;
  /** Lets go of the pictures of every other bedding: ten to twenty megabytes each. */
  only(kind: Litter): void;
};
/** Metres one texture tile covers. */
export const TILE = { wood: 0.6, fleece: 0.2, card: 0.24, soil: 0.2, bedding: 0.4 };
/** Hemp and shavings were pictured at their own size; the torn paper is shown larger than it was baked, a crumb about a centimetre across as in the shop. */
const LITTER_TILE: Record<Litter, number> = { paper: TILE.bedding, hemp: 0.24, aspen: 0.24 };
/** Metres one relief tile covers. */
export const FINE_TILE = { wood: 0.07, fleece: 0.034, card: 0.045 };
/** Width of the paper strips a cardboard tube is wound from, metres. */
export const CARD_STRIP = 0.0572;

const tiled = (t: Texture): void => {
  t.wrapS = t.wrapT = RepeatWrapping;
  t.anisotropy = 8;
};

/** Every picture that will be asked for with this bedding in the cage. */
export const textureFiles = (base: string, kind: Litter): string[] =>
  [...NAMES, ...RELIEFS, `${kind}_c`, `${kind}_nh`, ...(kind === 'paper' ? ['fluff_c', 'fluff_n'] : [])].map(n => `${base}${n}.webp`);

export async function loadTextures(base: string): Promise<Textures> {
  const out = {} as Textures;
  const litter = new Map<Litter, Promise<readonly [Texture, Texture]>>();
  const get = async (name: string, size: number, from: string | Blob = `${base}${name}.webp`): Promise<Texture> => {
    const t = await picture(from, { imageOrientation: 'flipY' });
    tiled(t);
    if (name.endsWith('_c')) t.colorSpace = SRGBColorSpace;
    t.repeat.setScalar(1 / size);
    return t;
  };
  await Promise.all([
    ...NAMES.map(async n => {
      out[n] = await get(n, TILE[n.split('_')[0] as keyof typeof TILE]);
    }),
    ...RELIEFS.map(async n => {
      const file = await fetched(`${base}${n}.webp`),
        make = async () => relief(await decoded(file));
      remade([(out[n] = await make())], async () => [await make()]);
    }),
  ]);
  /** Files of the beddings that have lain here, about a megabyte each: the net may be gone when one is wanted again. */
  const files = new Map<string, Blob>();
  const kept = async (name: string, size: number): Promise<Texture> => {
    const file = files.get(name) ?? (await fetched(`${base}${name}.webp`)),
      t = await get(name, size, file);
    files.set(name, file);
    return t;
  };
  out.litter = kind => {
    let p = litter.get(kind);
    if (!p) {
      p = both(kept(`${kind}_c`, LITTER_TILE[kind]), kept(`${kind}_nh`, LITTER_TILE[kind]));
      litter.set(kind, p);
      p.catch(() => litter.get(kind) === p && litter.delete(kind)); // whoever asks next asks the net again
    }
    return p;
  };
  let lumps: Promise<readonly [Texture, Texture]> | null = null;
  out.lumps = () => {
    if (!lumps) {
      const p = (lumps = both(kept('fluff_c', 1), kept('fluff_n', 1)));
      p.catch(() => lumps === p && (lumps = null));
    }
    return lumps;
  };
  const drop = (p: Promise<readonly Texture[]> | null): void =>
    void p?.then(
      all => all.forEach(t => t.dispose()),
      () => undefined,
    );
  out.only = kind => {
    for (const [k, p] of litter) if (k !== kind && litter.delete(k)) drop(p);
    if (kind === 'paper') return;
    drop(lumps);
    lumps = null;
  };
  return out;
}

/** Turns a grey height picture into slope (red, green) and height (blue): one small file, one lookup, exact normals. */
function relief(image: ImageBitmap): DataTexture {
  const n = image.width;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = n;
  const g = canvas.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(image, 0, 0);
  image.close();
  const src = g.getImageData(0, 0, n, n).data;
  const out = new Uint8Array(n * n * 4);
  const h = (x: number, y: number): number => src[(((y + n) % n) * n + ((x + n) % n)) * 4]!;
  const byte = (v: number): number => Math.min(255, Math.max(0, Math.round(127.5 + v)));
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const k = (y * n + x) * 4;
      out[k] = byte(h(x - 1, y) - h(x + 1, y));
      out[k + 1] = byte(h(x, y - 1) - h(x, y + 1));
      out[k + 2] = h(x, y);
      out[k + 3] = 255;
    }
  }
  const t = new DataTexture(out, n, n);
  tiled(t);
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

/** Flat stand-ins so the world can be built without a browser (tests). */
export function blankTextures(): Textures {
  const out = {} as Textures;
  const flat = (r: number, g: number, b: number): DataTexture => {
    const t = new DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
    t.needsUpdate = true;
    return t;
  };
  const pair = [flat(200, 195, 185), flat(128, 128, 128)] as const;
  for (const n of NAMES) out[n] = n.endsWith('_c') ? flat(150, 140, 125) : flat(128, 128, 255);
  for (const n of RELIEFS) out[n] = flat(128, 128, 128);
  out.litter = out.lumps = () => Promise.resolve(pair);
  out.only = () => undefined;
  return out;
}
