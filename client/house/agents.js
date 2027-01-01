// Who has a room, in which colours, what they build and how. The page of the real game will get this from the server; until then
// these four build four robots by ready-made lists of acts (shop/maker.js).
//   col, row: where the room is. own: their loud colour. wall: the plaster of their room. felt: what lies on their bench. look: what they look like (crew/looks.js)
//   robot: file in public/look/robots. pace: how fast their hands are. turn: how the robot stands on the bench (radians)
//   fetch: parts they get from the store on their way; these are missing on the bench until then
//   from: what they do when the page opens: the name of an act and a part (and 'last' for the last time it is done), or 'store': they are up there
//   fetched: when the page opens they have been to the store already
export const AGENTS = [
  {
    name: 'Wick', col: 0, row: 0, own: '#c8402a', wall: '#cb988a', felt: '#7ba195', robot: 'tenderiser', turn: -0.5, pace: 0.8, tote: 'red',
    fetch: ['pack', 'esc_w', 'kill'], from: ['bolt', 'tower_l', 'last'], fetched: true,
    look: { body: 'bean', wear: ['goggles', 'red scarf', 'antennae'], mouth: 'smile', gloves: { style: 'glove', color: 'cream', cuff: 'tomato' }, eyes: { style: 'sparkle', color: 'amber' }, manner: 'easy' },
  },
  {
    name: 'Ada', col: 1, row: 0, own: '#1f8a80', wall: '#c3d3b4', felt: '#a493b4', robot: 'doorstop', turn: 0.42, pace: 0.75, tote: 'teal',
    fetch: ['pack', 'esc'], from: ['place', 'esc'], fetched: true,
    look: { body: 'owl', color: 'teal', wear: ['ear defenders'], manner: 'lively' },
  },
  {
    name: 'Bracket', col: 0, row: 1, own: '#f0b429', wall: '#8fa8b0', felt: '#a8966c', robot: 'mousetrap', turn: 0.34, pace: 0.8, tote: 'yellow',
    fetch: ['gm_l', 'gm_r', 'gm_w', 'pack'], from: 'store',
    look: { body: 'bear', color: 'honey', wear: ['apron', 'pencil'], mouth: 'smile', gloves: { style: 'glove', color: '#c08a4e', cuff: '#f7ead0' }, manner: 'easy' },
  },
  {
    name: 'Unit 4', col: 1, row: 1, own: '#2f62a4', wall: '#d8b878', felt: '#6c90b4', robot: 'lazy-susan', turn: 0.9, pace: 0.8, tote: 'blue',
    fetch: ['wm', 'pack', 'esc_w'], from: ['weld', 'stile_3'],
    look: { body: 'robot', color: 'blue', wear: ['hard hat'], manner: 'grand' },
  },
];

// Yolk and linen are light: letters on them are dark
export const letterOn = (own) => (own === '#f0b429' ? '#2a2019' : '#f7f0e0');
