// How big somebody is. Everything of the crew hangs on these few numbers.
// Bodies and gloves are as big as in the first picture of the workshop: a body looks over the bench, and a glove is small enough to
// work between the wheels of a robot. The tools are made to fit the gloves, not people. Screws keep their true size: they fit the robot.
export const UNIT = 0.0275;            // m to one unit of a body: an ordinary one is 0.38 m tall, half a metre with a hat on
export const HANDSIZE = 0.062;         // m to one unit of a hand: wrist to fingertip is about 0.11 m
export const CALM = 1.75;              // seconds for every metre a hand moves, at least: about 0.8 m/s at the fastest point of the way
export const GLOVES = 0.10;            // metres from the middle of one glove to the middle of the other while both work at one place
export const TEMPO = 0.95;             // how fast their clock goes: a little slower than ours, so that hands seem to have weight
export const TOOLFIT = 0.70;           // how much smaller than for people the tools are
