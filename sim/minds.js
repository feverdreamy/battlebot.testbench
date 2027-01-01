// What both drivers think, for the people watching: a word for what they are doing, why, and up to four numbers.
//
//   minds.take(side, frame, [state, why, [[name, value], …]])     60 times a second
//   minds.flush()    → { mind: { side: [[frame, state, why, values], …] } } for the next chunk of the tape, {} when nothing changed
//
// Written down only when it changes: words at once, numbers ten times a second at most.

const EVERY = 6;                   // frames between two rows that differ only in their numbers

export class Minds {
  constructor() {
    this.rows = {};
    this.last = [];
  }

  take(side, frame, mind) {
    if (!mind) return;
    const [state, why = '', values = []] = mind, last = this.last[side];
    const words = `${state}|${why}`, numbers = JSON.stringify(values);
    if (last?.words === words && (last.numbers === numbers || frame - last.frame < EVERY)) return;
    this.last[side] = { words, numbers, frame };
    (this.rows[side] ??= []).push([frame, state, why, values]);
  }

  flush() {
    const mind = this.rows;
    this.rows = {};
    return Object.keys(mind).length ? { mind } : {};
  }
}
