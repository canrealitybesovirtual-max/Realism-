import { hash32 } from '../core/rng';
import type { CoatLook, Genome, RatId, Sex } from '../core/types';
import { phenotype, type Phenotype } from './genetics';

type RGB = [number, number, number];
/** '#rrggbb' in sRGB to linear RGB. */
function lin(hex: string): RGB {
  const n = parseInt(hex.slice(1), 16);
  const f = (v: number) => {
    const s = v / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return [f(n >> 16), f((n >> 8) & 255), f(n & 255)];
}

interface Variety {
  name: string;
  base: string;
  under: string;
  tick: number;
  tickColor: string;
}
/**
 * Coat colours by genotype, tuned against the AFRMA / NFRS standards and AFRMA show photographs.
 * Key: agouti, chocolate, blue, pink-eyed as 0/1. Agouti hairs are banded: `base` is the dark guard hair and tip,
 * `tickColor` the warm band. In pink-eyed agoutis the band is the body colour and the guard hairs are silver.
 */
const VARIETIES: Record<string, Variety> = {
  '0000': { name: 'Black', base: '#292725', under: '#2f2c2a', tick: 0, tickColor: '#292725' },
  '0100': { name: 'Chocolate', base: '#483629', under: '#503d30', tick: 0, tickColor: '#483629' },
  '0010': { name: 'Blue', base: '#5a5d61', under: '#65686c', tick: 0, tickColor: '#5a5d61' },
  '0110': { name: 'Lilac', base: '#877a78', under: '#92867f', tick: 0, tickColor: '#877a78' },
  '0001': { name: 'Champagne', base: '#cfb79f', under: '#d9c6b1', tick: 0, tickColor: '#cfb79f' },
  '0101': { name: 'Pale champagne', base: '#dfccb4', under: '#e6d8c5', tick: 0, tickColor: '#dfccb4' },
  '0011': { name: 'Silver', base: '#c1c4c8', under: '#cccfd2', tick: 0, tickColor: '#c1c4c8' },
  '0111': { name: 'Pearl lilac', base: '#d3cac6', under: '#dcd5d0', tick: 0, tickColor: '#d3cac6' },
  '1000': { name: 'Agouti', base: '#4c3a2b', under: '#a29a90', tick: 0.62, tickColor: '#a17c57' },
  '1100': { name: 'Chocolate agouti', base: '#654630', under: '#b3a798', tick: 0.6, tickColor: '#ad8059' },
  '1010': { name: 'Blue agouti', base: '#5d6066', under: '#a9aeb4', tick: 0.55, tickColor: '#ab8f6e' },
  '1110': { name: 'Lilac agouti', base: '#8c7d76', under: '#c4bbb3', tick: 0.52, tickColor: '#c7a888' },
  '1001': { name: 'Silver fawn', base: '#d6a26c', under: '#f0e7db', tick: 0.22, tickColor: '#f1e2cd' },
  '1101': { name: 'Amber', base: '#dcb286', under: '#f2eade', tick: 0.2, tickColor: '#f4e8d8' },
  '1011': { name: 'Apricot agouti', base: '#d6b798', under: '#ece6df', tick: 0.22, tickColor: '#e6e3df' },
  '1111': { name: 'Pale apricot', base: '#e0c8ae', under: '#f0eae2', tick: 0.18, tickColor: '#efe9e2' },
};
const variety = (p: Phenotype): Variety => VARIETIES[`${+p.agouti}${+p.chocolate}${+p.blue}${+p.pinkEyed}`]!;

/** Points develop on the cool parts only: dark sepia, thinned by the same genes as the body colour. */
const POINT: Record<string, string> = { '00': '#3b2c24', '10': '#5a4131', '01': '#6b7078', '11': '#8d807b' };

const EYE_BLACK: RGB = lin('#0c0909'),
  EYE_RUBY: RGB = lin('#4b0f14'),
  EYE_PINK: RGB = lin('#c9404a');
const PINK_SKIN: RGB = lin('#e3ada0');
const WHITE: RGB = lin('#f3f0ea');

const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const scale = (a: RGB, k: number): RGB => [Math.min(1, a[0] * k), Math.min(1, a[1] * k), Math.min(1, a[2] * k)];

/** Fancy name in the order breeders write it: colour, marking, coat, ears. */
export function coatName(g: Genome): string {
  const p = phenotype(g.loci),
    parts: string[] = [];
  if (p.albino) parts.push('Albino');
  else if (p.points !== 'none') {
    const tint = p.pinkEyed
      ? 'Cream-point '
      : p.blue && p.chocolate
        ? 'Lilac-point '
        : p.blue
          ? 'Blue-point '
          : p.chocolate
            ? 'Chocolate-point '
            : '';
    parts.push(tint + (tint ? p.points : p.points === 'siamese' ? 'Siamese' : 'Himalayan'));
  } else parts.push(variety(p).name);
  // White spotting cannot be seen on a white body.
  if (!p.albino && p.points !== 'himalayan' && p.marking !== 'self') parts.push(p.marking);
  if (p.rex) parts.push(p.rex === 2 ? 'double rex' : 'rex');
  if (p.dumbo) parts.push('dumbo');
  return parts.join(' ');
}

/** Everything the coat shader needs, from the genes plus small stable individual differences. */
export function coatOf(g: Genome, sex: Sex, id: RatId): CoatLook {
  const p = phenotype(g.loci),
    h = hash32(id);
  const seed = (h & 0xffff) / 0x10000,
    vary = ((h >>> 16) & 0xff) / 0xff,
    vary2 = (h >>> 24) / 0xff;
  // Shade differs a little between rats, and bucks carry a slightly deeper, coarser coat.
  const shade = 1 + 0.16 * (vary - 0.5) - (sex === 'm' ? 0.03 : 0);
  const look: CoatLook = {
    name: coatName(g),
    base: WHITE,
    under: WHITE,
    tick: 0,
    tickColor: WHITE,
    hooded: 0,
    berkshire: 0,
    points: 0,
    albino: p.albino,
    eye: EYE_BLACK,
    skin: PINK_SKIN,
    rex: p.rex === 0 ? 0 : p.rex === 1 ? 0.65 + 0.2 * vary2 : 1,
    dumbo: p.dumbo,
    seed,
  };
  if (p.albino) {
    look.eye = EYE_PINK;
    // Old ivory tinge varies: bucks yellow a little with age and buck grease.
    const w = mix(WHITE, lin('#efe3cf'), (sex === 'm' ? 0.35 : 0.12) * vary);
    look.base = w;
    look.under = WHITE;
    look.tickColor = w;
    return copy(look);
  }
  if (p.points !== 'none') {
    const dark = p.pinkEyed ? lin(p.agouti ? '#d9b48c' : '#cdb7a2') : lin(POINT[`${+p.chocolate}${+p.blue}`]!);
    look.base = scale(p.agouti && !p.pinkEyed ? mix(dark, lin('#9a7450'), 0.35) : dark, shade);
    look.tickColor = [...look.base];
    look.points = p.points === 'himalayan' ? 1 : 0.62;
    // The body between the points: white, or in a siamese a medium beige that dilution pales.
    look.under = p.points === 'himalayan' ? WHITE : p.pinkEyed ? lin('#e6dbca') : mix(lin('#cdb99f'), look.base, 0.06);
    look.eye = p.points === 'himalayan' || p.pinkEyed ? EYE_PINK : EYE_RUBY;
    look.skin = mix(PINK_SKIN, look.base, p.pinkEyed ? 0.25 : 0.7);
  } else {
    const v = variety(p);
    look.base = scale(lin(v.base), shade);
    look.under = scale(lin(v.under), shade);
    look.tick = v.tick;
    look.tickColor = scale(lin(v.tickColor), shade);
    look.eye = p.pinkEyed ? EYE_PINK : p.blue && p.chocolate ? EYE_RUBY : EYE_BLACK;
    // Ears, feet and tail carry some of the coat's pigment; pink-eyed rats have almost none.
    look.skin = mix(PINK_SKIN, lin(p.blue ? '#6f6c74' : p.chocolate ? '#6b4d42' : '#4f4240'), p.pinkEyed ? 0.05 : p.blue ? 0.5 : 0.55);
  }
  if (p.points !== 'himalayan') {
    if (p.marking === 'hooded') {
      look.hooded = 1;
      look.skin = mix(look.skin, PINK_SKIN, 0.55); // white feet and mostly white tail are bare pink
    } else if (p.marking === 'berkshire') {
      look.berkshire = 0.35 + 0.65 * vary2; // from an Irish chest spot to a full white belly
      look.skin = mix(look.skin, PINK_SKIN, 0.3);
    }
  }
  return copy(look);
}

/** Fresh, short-numbered arrays: coats are saved with every rat. */
function copy(l: CoatLook): CoatLook {
  const r = (c: RGB): RGB => [round(c[0]), round(c[1]), round(c[2])];
  return {
    ...l,
    base: r(l.base),
    under: r(l.under),
    tickColor: r(l.tickColor),
    eye: r(l.eye),
    skin: r(l.skin),
    seed: round(l.seed),
    berkshire: round(l.berkshire),
    rex: round(l.rex),
    tick: round(l.tick),
  };
}
const round = (x: number) => Math.round(x * 10000) / 10000;
