// Mass in kg and price in $ of the pieces with a drawing in each kit, as fabricate() has them: written by tools/kits.mjs, checked by test/mechparts.mjs.
export const MADE = {
  'humanoid': { pelvis: [0.28953, 14.6], flank: [0.27964, 59.7], deck: [0.18446, 7.7], spine: [0.24151, 8.1], backshell: [0.13527, 15.1], chest: [0.06264, 7.5], belly: [0.03734, 5.3], belt: [0.05671, 6.9], dot: [0.00412, 15], yoke: [0.19393, 142.7], hanger: [0.14493, 97.4], thigh: [0.26838, 80], thighplate: [0.05899, 7.4], thighshell: [0.02411, 3.5], shin: [0.24264, 69.8], shinplate: [0.05177, 6.7], shinshell: [0.02779, 3.9], cross: [0.10676, 79.2], foot: [0.25797, 229.3], sole: [0.08378, 7.6], toecap: [0.04366, 5.9], bracket: [0.08897, 48.2], upper: [0.09437, 56.3], pad: [0.01269, 2.3], humerus: [0.09225, 55.4], forearm: [0.18264, 112.8], gauntlet: [0.02662, 3.8], elbowpad: [0.00676, 1.6], palm: [0.0648, 8.4], fingers: [0.04045, 5.6], knuckle: [0.60369, 170.5], knucklepad: [0.05957, 5.2], skull: [0.25785, 27.9], visor: [0.00548, 1.6] },
  'quadruped': { floorplate: [0.49464, 12.4], endplate: [0.25941, 59], sideplate: [0.227, 7.8], sideshell: [0.07182, 8.5], backdeck: [0.63237, 14], tableplate: [0.19706, 13.7], cap: [0.05224, 6.4], hipbracket: [0.11546, 68.6], thigh: [0.20837, 64.2], inlay: [0.04332, 5.7], dot: [0.00412, 15], shank: [0.15712, 79.5], shankguard: [0.01749, 2.8], ball: [0.01925, 19] },
  'hand-5': { palm: [0.0648, 8.4], fingers: [0.04045, 5.6] },
  'hand-5-right': { palm: [0.0648, 8.4], fingers: [0.04045, 5.6] },
  'gripper-60': { gripbody: [0.25845, 127.9], jawplate: [0.07598, 74.5] },
  'foot-sprung': { ankle: [0.1295, 56.2], footplate: [0.21503, 159.1], footsole: [0.06027, 7.2] },
  'gyro-90': { stand: [0.32101, 217.8], cradle: [0.09626, 64.1], flywheel: [0.71156, 91.2] },
  'pack-back': { backplate: [0.19092, 8.5], backcover: [0.13293, 14.9] },
  'hammer-hand': { grip: [0.26453, 55.2], hammerhead: [1.03932, 313.3] },
  'blade-hand': { grip: [0.16436, 38.1], guard: [0.04942, 23.9], bladesteel: [0.53377, 36.8] },
  'shield-hand': { grip: [0.15308, 36.3], shieldplate: [1.4517, 182.6], shieldarm: [0.09715, 44] },
  'saw-hand': { grip: [0.17334, 39.8], sawhead: [0.20209, 78.2], sawsteel: [0.2265, 19] },
  'knuckles-5': { knuckle: [0.60369, 170.5], knucklepad: [0.05957, 5.2] },
  'knuckles-5-right': { knuckle: [0.60369, 170.5], knucklepad: [0.05957, 5.2] },
};
