// The two lamps that go with a pair of mechs in a fight. box/rig.js hangs them up, show/close.js asks on which side of the lens the key gets at the machines.
// m from the pair, m over the floor, rad round it from where the lens stands. The first is the key on the side of the lens, the second comes from behind
export const FILM = {
  yard: [{ level: 1.3, colour: '#ffe6c4', far: 7.6, up: 7.4, turn: 0.95, angle: 0.52, beam: 0.15 }, { level: 0.95, colour: '#c3d3ff', far: 7.4, up: 6.6, turn: 2.72, angle: 0.50, beam: 4.5 }],
  box: [{ level: 0.62, colour: '#ffe9cf', far: 2.5, up: 2.55, turn: 0.95, angle: 0.44, beam: 0.05 }, { level: 0.85, colour: '#c9d8ff', far: 2.6, up: 2.5, turn: 2.72, angle: 0.44, beam: 0.8 }],
};
