import { WEANED_DAY } from '../sim/lifecycle';
import type { Agent } from './agent';
import { stepOf, STUFFED } from './trust';

/** Until this day a pup hears as little as it sees. */
const HEARS = 13;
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
  if (a.days < WEANED_DAY && id === 'huddle') return a.days < HEARS ? 'Blind and deaf still, warm in the heap.' : 'At the teat, or waiting for it.';
  if (a.days < HEARS && !a.asleep) {
    if (id === 'walk' || id === 'squeeze') return `Paddling blind towards warmth and milk, nose first.`;
    if (id === 'idle' || id === 'sniff') return `Blind and deaf still: the nose is all ${she} has to go by.`;
  }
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
  if (a.goal === 'delivery' && a.rat.pregnancy) return `Her pups are on their way. She wants quiet now.`;
  if (a.goal === 'lastSleep') return a.asleep ? `Fast asleep, and very tired.` : `Very tired, and on ${her} way to bed.`;
  if (a.goal === 'court') return `Courting${mate ? ` ${mate}` : ''}: never more than a nose behind.`;
  if (a.goal === 'courted') return `In season tonight: she darts off, stops, and waits for him.`;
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
  // Just asked for something: what it made of that, and the look at you that means "was that it?".
  if (a.goal === 'cue' && a.attempt && (id === 'idle' || id === 'beg')) return `${a.attempt.did}. Now looking up at you: was that it?`;
  switch (id) {
    case 'brux':
      return mind(n.safety, 'Bruxing softly: content.', 'Bruxing softly: content.', 'Grinding the teeth: calming down.');
    case 'eat':
      return a.act.holding === 'treat'
        ? `Enjoying a treat, held in both paws.`
        : n.hunger > 0.6
          ? 'Eating fast: that was real hunger.'
          : mind(n.safety, 'Eating with both paws, unhurried.', 'Eating with both paws, eyes on the room.', 'Eating in a hurry, ready to run.');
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
      return mind(n.safety, 'Washing, nose to tail: relaxed.', 'Washing, with one ear on the room.', 'A quick, nervous wash.');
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
      if (mate && (a.goal === 'nurse' || a.goal === 'delivery')) return `Washing ${mate}, as she does all of them.`;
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
      return a.hub.clock - a.awakeSince < 30 ? 'Just up, still a little sleepy.' : 'A yawn: winding down.';
    case 'stretch':
      return a.hub.clock - a.awakeSince < 30 ? 'Just up, still a little sleepy.' : 'A good long stretch.';
    case 'beg':
      return `Looking at you and waiting: is there something for ${them}?`;
    case 'take':
      return a.act.holding ? `Taking it from your fingers, ever so gently.` : `Reaching for what you are holding out.`;
    case 'climb':
      return 'Up on the bars, seeing what there is to see.';
    case 'jump':
      // (On its way somewhere, called or not, a leap is only a leap.)
      if (a.goal !== 'cue' || a.learner.latest(a.hub.clock)?.a !== 'jump') return 'A leap: measured with a look, then off in one go.';
      return asked(a, id);
    case 'spin':
    case 'stand':
    case 'fetch':
    case 'pressLever':
      if (a.goal === 'maze') return 'Found the treat.';
      return a.goal === 'cue' ? asked(a, id) : id === 'stand' && mate ? `Up on the hind legs, sizing up ${mate}.` : 'Trying something out.';
    case 'rearUp':
      return `Up on ${her} toes, sniffing the air.`;
  }
  if (a.full > STUFFED && a.hub.offer.active && a.hub.offer.what === 'treat') return `Full up: no more treats for now, thank you.`;
  if (a.low > 0.55) return n.company > 0.8 ? `Sitting hunched and doing little: ${she} is lonely.` : `Quiet and withdrawn. Keep an eye on ${them}.`;
  if (a.goal === 'meet' || a.goal === 'met') return `Stiff and careful: ${she} does not know this rat yet.`;
  if (n.thirst > 0.75) return `Restless and searching: thirsty.`;
  if (n.hunger > 0.75) return `Restless and searching: hungry.`;
  if (a.wary > 0.35) return `One eye on you: not sure of you yet.`;
  if (id === 'rest' || id === 'flop' || (id === 'idle' && m.sleepiness > 0.55))
    return mind(
      n.safety,
      m.joy > 0.4 ? 'Lying about, eyes half shut: comfortable.' : 'Taking it easy.',
      'Resting, but not asleep: keeping an ear out.',
      `Lying low: ${she} would rather not be noticed.`,
    );
  if (a.goal === 'visitor') return a.wary > 0.2 ? `Drawn to you and not at all sure about it.` : `Nose working: who is that?`;
  if (id === 'sniff') return a.metAt > a.hub.clock - 6 ? 'Whiskers going, reading you by nose.' : 'Whiskers going, following a scent.';
  if (id === 'walk' || id === 'squeeze')
    return a.goal === 'explore'
      ? 'On the rounds, checking every corner.'
      : a.goal === 'visitYou'
        ? 'Coming over to see you.'
        : a.goal === 'follow' || a.goal === 'greet'
          ? 'Off to see a friend.'
          : a.goal === 'suckle'
            ? `Off to ${her} mother for milk.`
            : a.goal === 'sleep' && m.sleepiness > 0.3
              ? `On ${her} way to bed.`
              : mind(n.safety, 'On the move, ears up and tail loose.', 'On the move, stopping to listen.', 'Slinking along, low and careful.');
  return mind(n.safety, 'Alert and calm, listening.', 'Listening: something has caught the ear.', 'Tense, and listening hard.');
}
/** The same words for ease and worry as in the panel's Safety line: under 0.3 at ease, up to 0.55 watchful, above that uneasy. */
function mind(safety: number, easy: string, watchful: string, uneasy: string): string {
  return safety < 0.3 ? easy : safety < 0.55 ? watchful : uneasy;
}
const cap = (s: string): string => s[0]!.toUpperCase() + s.slice(1);
/** How well it knows the trick it is busy with. */
function asked(a: Agent, id: string): string {
  const l = a.learner.latest(a.hub.clock),
    t = id === 'pressLever' ? 'lever' : (id as 'spin' | 'stand' | 'jump' | 'fetch');
  if (!l || l.ctx !== t) return `Not what you asked for, but worth a try.`;
  const sure = a.learner.level(t);
  return sure > 0.7 ? `Knows this one by heart.` : sure > 0.25 ? `Getting the idea of what you asked for.` : `Guessing at what you asked for.`;
}
