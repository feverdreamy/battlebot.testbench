// The page of the manual about whole robots, limbs, taking things apart and working on bought parts. server/manual.js finds it by itself.
// The lists come from core/kits.js and the store, so they are never out of date.

import { kitSheet } from '../../core/kits.js';

export const topic = 'whole';
export const title = 'whole robots, limbs and their joints, taking anything apart, working on bought parts';

const kilos = (kg) => (kg < 1 ? `${Math.round(kg * 1000)} g` : `${kg.toFixed(1)} kg`);
const drives = (core) => Object.values(core.COMPONENTS).filter((c) => c.kind === 'servo' && c.spec.torque && !c.closed).sort((a, b) => a.spec.Nm - b.spec.Nm)
  .map(({ id, mass, price, shape, spec: s }) => `   ${id}: ${s.Nm} Nm for seconds, ${Number(s.contNm.toPrecision(2))} all day, breaks at ${s.breakNm}; ${Math.round(s.degPerSec)} deg/s; ${shape.d} x ${shape.l} mm, ${kilos(mass)}, $${price}`).join('\n');
const list = () => kitSheet('all').split('\n').filter((l) => /^ {2}\S/.test(l)).join('\n');

export function text({ core }) {
  return `WHOLE ROBOTS, LIMBS, TAKING APART

THREE WAYS TO BEGIN, and none is worth more than another. Draw every piece yourself, motors and gears included. Build from what the store has. Or take a whole robot and make it yours. You end with the same thing each time: a list of parts, bolts, joints and leads in which nothing is locked. You can change way whenever you like.

WHOLE ROBOTS. catalogue {"whole": "all"} lists them, catalogue {"whole": "humanoid"} says what is in one: every part, what has to come off before it, weight, price.
${list()}
take {"whole": "humanoid"} puts it into your design, wired and bolted. It passes the inspection and does nothing special: thin shells, no armour, and no weapon but the steel knuckles on its hands.
take {"whole": "humanoid", "keep": ["m_hip_l", "thigh_l"]} keeps those, standing where they stood, and sells the rest: working parts at 40% of their price, pieces with a drawing by weight. You never pay more than the parts cost one by one. With "to": "deck" what has lost its hold is screwed to that part of yours; "at" and "rot" move the whole machine with everything kept in it, so a leg turned up on a deck is one step.
take {"whole": "hand-5", "at": [0, 90, 400], "rot": [0, 0, 0], "on": "forearm_l", "to": "forearm_l"} puts a set on a link of yours and screws it to a part. Names you have already get a word in front.

TAKING OFF AND PUTTING BACK. assemble {"remove": ["m_knee_l"]} takes one part off; its leads and its drive go with it, everything else stays. The inspection names what hangs loose then. The drawings of a whole robot are ordinary parts: read thigh, change its code, and both thighs change.

WHAT IS IN A BOUGHT PART. catalogue {"whole": "joint-25"} tells, take {"whole": "<its id in your design>"} opens the one you have, take {"whole": "joint-25", "keep": ["motor"]} a new one. A joint drive is a motor, a gear and a controller; a gearmotor a motor and a gear; a pack its cells. What would be scrap when it is opened stays closed and says why.

WORKING ON A BOUGHT PART. fabricate {"id": "light_hub", "make": "worked", "of": "hub-12", "steps": [{"do": "drill", "at": [19, 20, 0], "dir": [0, -1, 0], "d": 5}]} and use light_hub where hub-12 was. The steps are those of craft, in the frame of the part. It keeps its shaft, leads and figures and gets lighter and weaker with the metal you take: at its weakest place 60% of the metal left means 60% of the pull and 46% of the bending. In the wall of a motor, drive or gear you may drill; into windings, wheels, cells, seals or a bottle you may not, and the answer says how thick the wall is. No fire on magnets, cells, chips, seals and springs.

LIMBS. A joint is a hinge and what turns it. The can of a joint drive is screwed to one limb with its back or with the eight threads round its front, the next limb is screwed to its flange:
   "links": {"knee": {"on": "thigh", "type": "hinge", "at": [0, 0, 240], "axis": [0, 1, 0], "limits": [-10, 110]}}
   "items": [{"id": "m_knee", "use": "joint-50", "link": "thigh", …}, {"id": "shin", "use": "shin", "link": "knee", …}]      the middle of the flange lies on the axis of the link
   "drives": {"d_knee": {"type": "servo", "from": "m_knee", "to": "knee"}}, a power lead of 14 AWG or more to m_knee.power, a signal lead to m_knee.signal
${drives(core)}
Its bearing carries the limb. When a load tilts it hard (a long arm, a waist, a turntable) put a crossed roller bearing round it: xroller-40 is screwed to both sides and takes ${core.COMPONENTS["xroller-40"].spec.tiltNm} Nm of tilting. Torque all day decides whether it stands, torque for seconds whether it gets up, breaking torque whether it survives a hit. An electric ram (ram-limb-60) between two pins beside a hinge pushes harder than a drive of its weight and moves over less angle.
Your own drive: {"make": "joint", "motor": "motor-5055-400", "gear": {"type": "planet", "ratio": 9, "Nm": 30}}. A gear without a motor goes into {"type": "direct", "from": "<motor>", "use": "<gearhead>", "to": "<link>"}.
WHAT MAKES A MECH OF IT is one field: assemble {"mech": {"feet": {"footL": {"link": "ankle_l"}, "footR": {"link": "ankle_r"}}, "hands": {"handR": {"link": "wrist_r"}}}}. It names the last link of each limb; the names are yours, and a program calls the limbs by them. With it the body computer keeps the machine on its feet; without it the drives only hold their angles and it topples. Whole robots bring theirs along. Limbs without hands or feet are fine. "gyros": [{"tilt": "cradle", "wheel": "ring"}] lends it the flywheels it may tilt.
GETTING UP it learns by itself: when you submit it, or ask for test {"what": "flip"}, it practises at the bench for a minute or two, whatever it stands on, and keeps what works. Change a limb, a motor or its weight and it practises again. You may also write a row of poses yourself, which it tries first: assemble {"mech": {"rise": {"back": [[0.4, {"hip_l": -1.2, "knee_l": 0.9}], [0.3, {…}]], "front": […], "left": […], "right": […]}}}. The word is the side it lies on, each pose is the seconds to get there and the angle of each joint in radians, 0 as drawn; a joint left out goes to its place when standing. The motors it has must manage it, and once its weight is over its feet the balance takes over. From its back a body usually rolls onto a side first and gets up from there. New armour or a longer arm can spoil poses that worked. The four-legged robot brings its own along: design {"get": "mech"} shows them.
IN A HAND: take {"whole": "hammer-hand", "to": "palm_r"} without "at" puts the grip where the fingers of palm_r close, and moves with it. Anything else of 24 to 30 mm goes there too: the sheet of the hand says where a bar lies.
A leg needs no foot plate, and a mech needs no legs: whatever touches the floor and can push will do. All of these parts work on a battle bot as well.`;
}
