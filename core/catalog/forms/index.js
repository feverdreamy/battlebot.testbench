// Every shape a component can have, by name. A form knows how to draw itself from a few dimensions and where its
// shaft, wires, mounting holes and collision hulls are:
//   tint(s) · build(kit, s, tint, opts) -> pieces · ports(s) · box(s) -> [min, max] · hulls(s) · axis(s) · mount(s) · pins(s)
import * as motors from './motors.js';
import * as electrics from './electrics.js';
import * as drivetrain from './drivetrain.js';
import * as clutch from './clutch.js';
import * as hardware from './hardware.js';
import * as joints from './joints.js';
import * as mech from './mech.js';
import * as bands from './bands.js';

export const FORMS = Object.fromEntries(
  [motors, electrics, drivetrain, clutch, hardware, joints, mech, bands]
    .flatMap((file) => Object.entries(file))
    .filter(([, form]) => typeof form?.build === 'function'),
);
