// Level 2 — The Mangrove Front. The Claw Legion's first line: sandbags in the mud, and a swamp tiger called Mudjaw.
import { Kit } from './kit';

const k = new Kit(2002);
k.clearing(22).hint('The drums are close. Stay behind the sandbags when they shoot.')
  .blaster()
  .field(34).trap(26, [
    [['soldier', -7, 8], ['soldier', 7, 9]],
    [['soldier', -10, 6], ['soldier', 0, 10], ['soldier', 10, 6]],
  ]).checkpoint().heart(-5)
  .creek(20).hint('Swim across. HOP swims up, SLIDE dives.')
  .guard('snake', -6, 1).guard('snake', 6, 1)
  .field(36).trap(28, [
    [['boar', -8, 9], ['boar', 8, 9], ['soldier', 0, 12]],
    [['soldier', -11, 7], ['soldier', 11, 7], ['spider', -4, 11], ['spider', 4, 11]],
    [['tiger', 0, 10], ['soldier', -9, 6], ['soldier', 9, 6]],
  ]).checkpoint().relic(-12)
  .gaps(3)
  .cliff(5).hint('Up the roots. There is a camp on top.')
  .field(32).guard('soldier', -8, 14).guard('soldier', 8, 18).trap(24, [
    [['soldier', -9, 8], ['soldier', 9, 8], ['soldier', 0, 11]],
    [['soldier', -12, 6], ['soldier', -4, 10], ['soldier', 4, 10], ['soldier', 12, 6]],
  ]).checkpoint().heart(6)
  .vines(3)
  .steps(5).relic(10)
  .tunnel()
  .field(40, 20, true).hint('It is dark in here. Watch for their eyes.').trap(32, [
    [['spider', -8, 10], ['spider', 8, 10], ['soldier', 0, 13]],
    [['soldier', -12, 8], ['soldier', 12, 8], ['boar', -5, 12], ['boar', 5, 12]],
    [['tiger', -6, 10], ['tiger', 6, 10], ['soldier', 0, 7]],
  ]).relic(14);

export const level02 = k.build(2, 'The Mangrove Front', {
  name: 'MUDJAW', hp: 110, fur: 0x9a7240, scale: 2.5, scar: false,
  summons: [['soldier', 'soldier'], ['soldier', 'soldier', 'spider']], rewardId: 'swimDash', reward: 'Swim Dash',
}, {
  intro: [
    'Past the bone gate the ground turns to mud. Sandbags. Stakes. Red flags with the claw. The Legion has dug in.',
    'In a cage by the water sits an old monkey, grey as river stone. “They took our young to dig for the Tyrant,” she says. “I am Mama Tiko. I am too old to be useful to them.”',
    'Hopper breaks the lock. Mama Tiko does not run. She points across the swamp. “Mudjaw keeps the keys to the other cages. Bring them back, stranger.”',
  ],
  outro: [
    'Mudjaw sinks into his own swamp. A ring of keys floats up where he stood.',
    'By nightfall forty monkeys are free. They do not cheer. They pick up the Legion’s wooden blasters and look at Hopper, waiting.',
    'Mama Tiko ties a strip of red cloth, torn from a claw flag, around the dog’s collar. “Now you have an army too. A small one.”',
  ],
}, { colors: { grass: 0x6aa84f, dirt: 0x8f7450, water: 0x4fa890, leaf: 0x2f8a55 }, fog: 0xb9dcc8 });
