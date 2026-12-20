export const RIG_BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head',
  'LArm', 'LForeArm', 'LHand', 'RArm', 'RForeArm', 'RHand',
  'LUpLeg', 'LLeg', 'LFoot', 'RUpLeg', 'RLeg', 'RFoot'] as const;
export type RigBone = (typeof RIG_BONES)[number];

/** rig bone -> CMU (cgspeed BVH) joints whose local rotations are composed in order */
export const CMU_MAP: Record<RigBone, string[]> = {
  Hips: ['Hips'], Spine: ['LowerBack', 'Spine'], Chest: ['Spine1'], Neck: ['Neck'], Head: ['Neck1', 'Head'],
  LArm: ['LeftShoulder', 'LeftArm'], LForeArm: ['LeftForeArm'], LHand: ['LeftHand'],
  RArm: ['RightShoulder', 'RightArm'], RForeArm: ['RightForeArm'], RHand: ['RightHand'],
  LUpLeg: ['LHipJoint', 'LeftUpLeg'], LLeg: ['LeftLeg'], LFoot: ['LeftFoot'],
  RUpLeg: ['RHipJoint', 'RightUpLeg'], RLeg: ['RightLeg'], RFoot: ['RightFoot'],
};

export const REQUIRED_CLIPS = ['idle', 'walk', 'run', 'hopStart', 'hopAir', 'land', 'climb', 'swingHang', 'swim',
  'punch1', 'punch2', 'kick', 'heavy', 'stickSwing', 'stickHeavy', 'roll', 'hurt', 'down'] as const;

export type AnimClip = { fps: number; loop: boolean; rootY: number[]; quats: number[][] };
export type AnimFile = { bones: string[]; clips: Record<string, AnimClip> };
