// Display models of what turns things: motors, gearmotors, servos. See README.md for how to make one.
//   drive-common.js     shafts, bullet contacts, solder tabs, outlines, print
//   drive-outrunner.js  outrunners, in some fifteen designs, chosen by size and proportion
//   drive-inrunner.js   closed motors with fins · drive-brushed.js  tin cans with a lid, and the large ones with end bells
//   drive-gearbox.js    planetary and spur gearboxes with one of these behind them
//   drive-servo.js      servos in four builds, with their arms
//   drive-joint.js      joint drives, gears without a motor, crossed roller bearings, the servo with a flange
// node client/parts/drive-check.mjs says whether they fit the catalogue
import { outrunner } from './drive-outrunner.js';
import { inrunner } from './drive-inrunner.js';
import { brushedcan } from './drive-brushed.js';
import { gearmotor, spurbox } from './drive-gearbox.js';
import { servo } from './drive-servo.js';
import { blockservo, crossroller, gearhead, jointdrive } from './drive-joint.js';

export const ids = {};
export const forms = { outrunner, inrunner, brushedcan, gearmotor, spurbox, servo, jointdrive, gearhead, crossroller, blockservo };
export const kinds = {};
