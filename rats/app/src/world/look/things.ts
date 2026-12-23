import { hash32 } from '../../core/rng';
import type { Placed } from '../layout';
import { at } from './bucket';
import { bottle, bowl } from './feeding';
import { mazeWall } from './maze';
import type { Buckets } from './parts';
import { lever } from './small';
import { nesting, rope, straps } from './soft';
import { tunnel } from './tunnel';
import { wheelStand } from './wheel';
import { chew, digBox, gap, nest, ramp, shelf } from './wooden';

export { bottleGlass } from './feeding';
export { mazeBoard } from './maze';
export { Buckets } from './parts';
export { ballForm, paddle, treatForm } from './small';
export { hammockCloth } from './soft';
export { wheelRotor } from './wheel';
export { soil } from './wooden';

/** Models the still parts of one item into the shared materials. */
export function build(p: Placed, B: Buckets): void {
  const M = at(p.x, p.y, p.z, p.yaw),
    seed = hash32(p.item.id),
    v = p.item.variant;
  switch (p.kind) {
    case 'foodBowl':
      bowl(B, M, v);
      break;
    case 'waterBottle':
      bottle(B, M);
      break;
    case 'wheel':
      wheelStand(B, M);
      break;
    case 'tunnel':
      tunnel(B, M, v, p.item.wear, seed);
      break;
    case 'hammock':
      straps(B, p, M);
      break;
    case 'nestBox':
      nest(B, M);
      break;
    case 'chewBlock':
      chew(B, M, p.item.wear, seed);
      break;
    case 'digBox':
      digBox(B, M);
      break;
    case 'shelf':
      shelf(B, M);
      break;
    case 'ramp':
      ramp(B, M, p.rise);
      break;
    case 'rope':
      rope(B, p);
      break;
    case 'lever':
      lever(B, M);
      break;
    case 'gap':
      gap(B, M, v);
      break;
    case 'nesting':
      nesting(B, M, p.item.amount, seed);
      break;
    case 'mazeWall':
      mazeWall(B, M);
      break;
    default:
      break;
  }
}
