import type { BehaviourId } from '../../../core/types';
import type { ActDef } from '../ctx';
import { FEED } from './feed';
import { GROOM } from './groom';
import { MOVE } from './move';
import { PLAY } from './play';
import { REST } from './rest';

/** Every behaviour the mind can ask for. */
export const ACTS: Readonly<Record<BehaviourId, ActDef>> = { ...MOVE, ...GROOM, ...FEED, ...REST, ...PLAY };
