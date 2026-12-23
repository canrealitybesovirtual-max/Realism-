import { WEANED_DAY } from '../sim/lifecycle';
import type { Agent } from './agent';
import { stepOf, STUFFED } from './trust';

/** What a person who knows rats would read from this one right now. One plain sentence. */
export function describe(a: Agent): string {
  const m = a.rt.mood,
    n = a.rat.needs,
    f = a.rat.sex === 'f',
    she = f ? 'she' : 'he',
    her = f ? 'her' : 'his',
    them = f ? 'her' : 'him',
    id = a.act.id,
    mate = a.act.partner ? a.hub.agents.get(a.act.partner)?.rat.name : undefined,
    withMate = mate ? ` with ${mate}` : '';
  if (a.days < WEANED_DAY && id === 'huddle')
    return a.days < 13 ? 'Blind and deaf still, warm in the heap.' : 'At the teat, or waiting for it.';
  if (id === 'startle') return `Something made ${them} jump.`;
  if (id === 'freeze') return `Frozen, ears forward: working out whether that is dangerous.`;
  if (m.fear > 0.55) return `Wide-eyed and tense: frightened. Give ${them} time and stay still.`;
  if (a.zone === 'hand' || a.zone === 'shoulder')
    return m.fear > 0.3
      ? `Stiff in your hands and looking for a way down.`
      : id === 'brux'
        ? 'Bruxing on you, eyes boggling: as happy as a rat gets.'
        : id === 'allogroom'
          ? `Licking you, the way ${she} would groom a friend.`
          : a.zone === 'shoulder'
            ? 'Settled on your shoulder, taking in the view.'
            : 'Sitting loosely in your hands: at ease.';
  if (id === 'peek')
    return stepOf(a) === 'hide' ? `Watching you from cover. ${cap(she)} does not know you yet.` : 'Nose out, making sure it is safe.';
  if (a.asleep)
    return id === 'sleepPile'
      ? `Asleep in a heap${withMate}.`
      : id === 'sleepFlat'
        ? 'Stretched out asleep: warm and unworried.'
        : 'Curled up asleep.';
  if (a.rat.illness && a.rat.illness.severity > 0.45 && (id === 'rest' || id === 'idle'))
    return `Sitting hunched with a rough coat: ${she} is not well.`;
  if (a.goal === 'flee') return `On the run for cover.`;
  switch (id) {
    case 'brux':
      return 'Bruxing softly: content.';
    case 'eat':
      return a.act.holding === 'treat'
        ? `Enjoying a treat, held in both paws.`
        : n.hunger > 0.6
          ? 'Eating fast: that was real hunger.'
          : 'Eating with both paws, unhurried.';
    case 'drink':
      return 'Lapping at the bottle.';
    case 'carry':
      return a.act.holding === 'paper'
        ? `Carrying paper to ${her} nest.`
        : a.act.holding
          ? `Taking ${her} food somewhere quieter.`
          : mate
            ? `Carrying ${mate} back to the nest.`
            : `Carrying something.`;
    case 'groomFace':
    case 'groomFlank':
      return `Washing, nose to tail: relaxed.`;
    case 'scratch':
      return a.rat.illness?.kind === 'mites' ? `Scratching again: something is itching badly.` : 'Scratching an itch.';
    case 'wrestle':
      return `Play-wrestling${withMate}. No teeth in it.`;
    case 'pin':
      return `Has ${mate ?? 'the other'} on the back: ${she} is winning this round.`;
    case 'pinned':
      return `On ${her} back${mate ? ` under ${mate}` : ''}, giving in for now.`;
    case 'chase':
      return `Chasing ${mate ?? 'another rat'}.`;
    case 'allogroom':
      return mate ? `Grooming ${mate}: a friend's service.` : 'Licking your hand.';
    case 'groomed':
      return `Being groomed${mate ? ` by ${mate}` : ''}, and holding still for it.`;
    case 'popcorn':
      return 'Popcorning: pure high spirits.';
    case 'wheel':
      return 'Running in the wheel, lost in it.';
    case 'dig':
      return 'Digging, busy and curious.';
    case 'chew':
      return `Wearing ${her} teeth down on the block.`;
    case 'nest':
      return a.rat.pregnancy ? `Building ${her} nest: the pups are not far off.` : `Arranging ${her} bed.`;
    case 'nurse':
      return `Nursing ${her} pups.`;
    case 'yawn':
    case 'stretch':
      return `Just up, still a little sleepy.`;
    case 'beg':
      return `Looking at you and waiting: is there something for ${them}?`;
    case 'climb':
      return 'Up on the bars, seeing what there is to see.';
    case 'spin':
    case 'stand':
    case 'jump':
    case 'fetch':
    case 'pressLever':
      return a.goal === 'cue' ? asked(a, id) : id === 'stand' && mate ? `Up on the hind legs, sizing up ${mate}.` : 'Trying something out.';
    case 'rearUp':
      return `Up on ${her} toes, sniffing the air.`;
  }
  if (a.full > STUFFED && a.hub.offer.active && a.hub.offer.what === 'treat') return `Full up: no more treats for now, thank you.`;
  if (a.low > 0.55)
    return n.company > 0.8 ? `Sitting hunched and doing little: ${she} is lonely.` : `Quiet and withdrawn. Keep an eye on ${them}.`;
  if (a.goal === 'meet' || a.goal === 'met') return `Stiff and careful: ${she} does not know this rat yet.`;
  if (n.thirst > 0.75) return `Restless and searching: thirsty.`;
  if (n.hunger > 0.75) return `Restless and searching: hungry.`;
  if (a.wary > 0.35) return `One eye on you: not sure of you yet.`;
  if (m.sleepiness > 0.55 || id === 'rest' || id === 'flop')
    return m.joy > 0.4 ? 'Lying about, eyes half shut: comfortable.' : 'Taking it easy.';
  if (a.goal === 'visitor') return a.wary > 0.2 ? `Drawn to you and not at all sure about it.` : `Nose working: who is that?`;
  if (id === 'sniff') return a.metAt > a.hub.clock - 6 ? 'Whiskers going, reading you by nose.' : 'Whiskers going, following a scent.';
  if (id === 'walk' || id === 'squeeze')
    return a.goal === 'explore'
      ? 'On the rounds, checking every corner.'
      : a.goal === 'visitYou'
        ? 'Coming over to see you.'
        : a.goal === 'follow' || a.goal === 'greet'
          ? 'Off to see a friend.'
          : 'On the move, ears up and tail loose.';
  return 'Alert and calm, listening.';
}
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** How well it knows the trick it is busy with. */
function asked(a: Agent, id: string): string {
  const l = a.learner.latest(a.hub.clock),
    t = id === 'pressLever' ? 'lever' : (id as 'spin' | 'stand' | 'jump' | 'fetch');
  if (!l || l.ctx !== t) return `Not what you asked for, but worth a try.`;
  const sure = a.learner.level(t);
  return sure > 0.7
    ? `Knows this one by heart.`
    : sure > 0.25
      ? `Getting the idea of what you asked for.`
      : `Guessing at what you asked for.`;
}
