// Level 4 — The Canopy Outpost. High in the trees, where Captain Talon watches the whole jungle.
import { Kit } from './kit';

const k = new Kit(4004);
k.clearing(18).hint('Their lookout is at the top of the trees. The only way is up.')
  .blaster()
  .cliff(6)
  .field(30).trap(24, [
    [['soldier', -8, 8], ['soldier', 8, 8], ['spider', 0, 11]],
    [['soldier', -11, 6], ['soldier', 0, 11], ['soldier', 11, 6], ['spider', -5, 9], ['spider', 5, 9]],
  ]).checkpoint().heart(-6)
  .vines(4).relic(11)
  .cliff(6)
  .gaps(5)
  .field(34).guard('soldier', -9, 15).guard('soldier', 9, 19).guard('soldier', 0, 24).trap(28, [
    [['soldier', -10, 9], ['soldier', 10, 9], ['tiger', 0, 12]],
    [['soldier', -12, 6], ['soldier', -4, 10], ['soldier', 4, 10], ['soldier', 12, 6]],
    [['tiger', -7, 9], ['tiger', 7, 9], ['soldier', 0, 12]],
  ]).checkpoint().heart(6)
  .tunnel().relic(-11)
  .vines(5)
  .field(30).trap(24, [
    [['soldier', -9, 8], ['soldier', 9, 8], ['soldier', 0, 11]],
    [['spider', -8, 9], ['spider', 8, 9], ['soldier', -12, 6], ['soldier', 12, 6], ['boar', 0, 10]],
  ]).checkpoint()
  .cliff(5)
  .field(38).trap(30, [
    [['soldier', -10, 9], ['soldier', 0, 12], ['soldier', 10, 9]],
    [['tiger', -8, 10], ['tiger', 8, 10], ['soldier', -12, 6], ['soldier', 12, 6]],
    [['soldier', -11, 7], ['soldier', -4, 11], ['soldier', 4, 11], ['soldier', 11, 7], ['tiger', 0, 6]],
  ]).relic(13);

export const level04 = k.build(4, 'The Canopy Outpost', {
  name: 'CAPTAIN TALON', hp: 135, fur: 0xd0502c, scale: 2.5, scar: true, pounceFromStart: true, speed: 1.1,
  summons: [['soldier', 'soldier', 'spider'], ['soldier', 'soldier', 'soldier', 'spider']], rewardId: 'swingLaunch', reward: 'Swing Launch',
}, {
  intro: [
    'From the canopy, Captain Talon’s lookouts can see every path in the jungle. While they watch, nobody else gets free.',
    'The monkeys can climb anything, but they cannot fight a tiger. “We will cut their ropes and steal their blasters,” says Mama Tiko. “You do the loud part.”',
    'Pip salutes, badly, with the wrong hand. The dog licks his face. Then they start to climb.',
  ],
  outro: [
    'Talon falls a long way. The outpost’s great drum, the one that warned the Tyrant, splits down the middle.',
    'In the Captain’s map room is a map of all twenty-two lands, and a red line drawn through the middle of them: a road, straight to the Tyrant’s hall.',
    'At the bottom, in careful tiger-script: “WHEN THE DIGGING IS DONE, THE JUNGLE WILL NOT BE NEEDED.”  Hopper folds the map inside the crayon drawing.',
  ],
}, { colors: { stone: 0x9a866c, leaf: 0x3aa05a, grass: 0x7cc85a }, fog: 0xd2e8ff });
