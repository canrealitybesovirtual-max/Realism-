import { hash32 } from '../../core/rng';
import type { Placed } from '../layout';
import { LID } from '../lid';
import { at } from './bucket';
import { bottle, bowl } from './feeding';
import { mazeWall } from './maze';
import type { Buckets } from './parts';
import { lever } from './small';
import { clips, rope } from './soft';
import { nesting } from './tissue';
import { tunnel } from './tunnel';
import { wheelStand } from './wheel';
import { chew, digBox, gap, nest, nestLid, ramp, shelf } from './wooden';
import { Webbing } from './webbing';

export { bottleGlass } from './feeding';
export { BOWL_Y, goalOf, mazeFloor, mazeFrame } from './maze';
export { Buckets } from './parts';
export { ballForm, paddle, treatForm } from './small';
export { hammockCloth } from './soft';
export { pelletForm } from './food';
export { bunch } from './tissue';
export { wheelRotor } from './wheel';
export { nestLid, soil } from './wooden';

/** Models the still parts of one item into the shared materials. `open`: the lid of the nest box it is, or lies in, is up.
 *  `whole`: with parts that move when it stands in the cage, where the view draws them by themselves. `home`: the nest box it lies in. */
export function build(p: Placed, B: Buckets, open = false, whole = true, home: Placed | null = null): void {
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
      clips(B, p, M);
      if (whole) B.fabric.add(new Webbing(p.item.id).geometry, M, { rough: 0.9, uv: 'keep' });
      break;
    case 'nestBox':
      nest(B, M, open);
      if (whole) B.wood.add(nestLid(), M.clone().multiply(at(0, LID.y, LID.z)), { rough: 0.5, uv: 'keep' });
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
      nesting(B, p, seed, open ? 1 : 0.55, home);
      break;
    case 'mazeWall':
      mazeWall(B, M);
      break;
    default:
      break;
  }
}
