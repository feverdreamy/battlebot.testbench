// Three pictures of somebody one has met: the machine from outside, the last fight against it, and the blow that did most.
import { filmStrip, robotPicture } from './pictures.js';

// frames: of server/story.js, as they were drawn for the report. t: when that blow fell
export function memories(core, mine, theirs, frames, t) {
  const start = frames[0], [first] = [...frames].sort((a, b) => Math.abs(a.t - t) - Math.abs(b.t - t));
  const moment = first === start && frames[1] ? frames[1] : first;
  return [
    robotPicture(core, theirs, { view: 'iso, front, left, top', labels: false }),
    filmStrip(core, mine, frames, theirs),
    core.draw(mine, { view: 'iso', w: 1000, h: 720, labels: false, grid: true, poses: moment.poses, t: moment.t, against: { target: theirs, poses: moment.against } }),
  ];
}
