// Level 3 — The Bamboo Road. The Legion's supply road, guarded by the quick and cruel Sergeant Rattle.
import { Kit } from './kit';

const k = new Kit(3003);
k.clearing(20).hint('This is their supply road. Every crate has the claw on it.')
  .blaster()
  .gaps(4)
  .field(34).trap(26, [
    [['soldier', -8, 8], ['soldier', 8, 8], ['snake', 0, 11]],
    [['soldier', -11, 6], ['soldier', 0, 11], ['soldier', 11, 6], ['boar', 0, 6]],
  ]).checkpoint().heart(-6)
  .tunnel().relic(-10)
  .field(36).guard('soldier', -9, 16).guard('soldier', 9, 20).trap(28, [
    [['soldier', -10, 9], ['soldier', 10, 9], ['spider', 0, 12]],
    [['boar', -7, 10], ['boar', 7, 10], ['soldier', -12, 6], ['soldier', 12, 6]],
    [['soldier', -8, 9], ['soldier', 0, 12], ['soldier', 8, 9], ['tiger', 0, 6]],
  ]).checkpoint()
  .cliff(7).hint('The road climbs. Keep going up.')
  .field(28).trap(22, [
    [['soldier', -8, 8], ['soldier', 8, 8]],
    [['soldier', -11, 6], ['soldier', -4, 10], ['soldier', 4, 10], ['soldier', 11, 6]],
  ]).checkpoint().heart(5)
  .vines(4).relic(-11)
  .steps(7)
  .creek(18)
  .field(40).trap(32, [
    [['tiger', -7, 10], ['soldier', 7, 10], ['soldier', 0, 13]],
    [['soldier', -12, 7], ['soldier', -5, 11], ['soldier', 5, 11], ['soldier', 12, 7]],
    [['tiger', -6, 9], ['tiger', 6, 9], ['soldier', 0, 12], ['soldier', 0, 6]],
  ]).relic(13);

export const level03 = k.build(3, 'The Bamboo Road', {
  name: 'SERGEANT RATTLE', hp: 120, fur: 0xe8b83a, scale: 2.3, scar: false, pounceFromStart: true, speed: 1.15,
  summons: [['soldier', 'soldier'], ['soldier', 'soldier', 'soldier']], rewardId: 'slideKick', reward: 'Slide Kick',
}, {
  intro: [
    'The freed monkeys know the Legion’s road through the bamboo. Food, blasters, chains: all of it rolls this way, up to the Tyrant.',
    'A young monkey called Pip rides on the dog’s back and will not get off. Pip’s brother was taken up this road three moons ago.',
    'In Hopper’s coat pocket is a folded drawing: a house, a stick figure, a dog, and “COME HOME” in crayon. Hopper looks at it once, and puts it away.',
  ],
  outro: [
    'Sergeant Rattle’s whistle lies in the dust. Without it, his soldiers drop their blasters and run.',
    'In the last supply cart, under a tarp, are nine small monkeys in chains. One of them looks up. Pip makes a sound that is not a word.',
    'Pip’s brother is thin, and he does not speak yet. But he holds on. Hopper carries both of them down the road on one arm.',
  ],
}, { colors: { leaf: 0x86b84a, wood: 0xb8a24c, grass: 0x8fca55, dirt: 0xc49a5c }, fog: 0xdcebb4 });
