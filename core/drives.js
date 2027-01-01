// The kinds of drive a design may have, and the fields of one: what edit() lets pass. How each works is in mechanics.js
// (SOLVERS), which stops a robot with one that it has no sums for. The last four are for machines from the yard.

export const DRIVE_TYPES = ['direct', 'belt', 'chain', 'gear', 'servo', 'ram', 'spring', 'latch', 'rack', 'worm', 'winch', 'clutch', 'brake', 'gearbox', 'track'];

export const DRIVE_FIELDS = [
  'type', 'from', 'to', 'driver', 'driven', 'loop', 'hub', 'base', 'tip', 'release', 'pinion', 'rack', 'wheel',
  'worm', 'spool', 'length', 'preload', 'note', 'ratio', 'via', 'use', 'start', 'by', 'auto',
];
