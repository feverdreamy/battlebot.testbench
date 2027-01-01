// What an agent is told about edges: what cuts, what only dents, what ruins an edge. The numbers come out of the same sums as in the
// fight (core/edge.js).
import * as Edge from '../../core/edge.js';

export const topic = 'edges';
export const title = 'edges, points and cutting: how sharp, of what, at which speed; what blunts them; wires and rubber';

const f = (x) => (x < 0.095 ? x.toFixed(2) : x < 9.5 ? x.toFixed(1) : x.toFixed(0));
const EDGES = [['ground 15° from both sides (30°), 0.05', { angle: 30, radius: 0.05 }], ['ground to 60°, 0.05', { angle: 60, radius: 0.05 }], ['square corner from the mill, 0.35', { angle: 90, radius: 0.35 }]];
const ON = [['6061', 'al6061'], ['mild steel', 'steel-mild'], ['titanium', 'ti64'], ['AR500', 'ar500'], ['UHMW', 'uhmw']];
const ENDS = { holds: '', crushed: ' crushed', chipped: ' chips', rolled: ' rolls over' };

function table(M, tool, J) {
  return EDGES.map(([name, e]) => `   ${name} mm round: ${ON.map(([say, id]) => {
    const m = M[id], x = Edge.depthByWork(e, m.hardness, J * tool.hardness / (tool.hardness + m.hardness), 10);
    return `${say} ${f(x)} mm${ENDS[Edge.verdict(e, tool, m.hardness, x)]}`;
  }).join(', ')}`).join('\n');
}

function points(M) {
  const e = { angle: 30, radius: 0.2 };
  return ON.slice(0, 4).map(([say, id]) => `${say} ${f(Edge.pointDepthByForce(e, M[id].hardness, 5000))} mm`).join(', ');
}

export function text({ core }) {
  const M = core.MATERIALS, s7 = M.s7, knife = { angle: 30, radius: 0.05 }, square = { angle: 90, radius: 0.35 };
  const wire = (awg) => `AWG ${awg} from ${Math.round(Edge.wireSpeed(knife, Edge.areaOf(awg)))} m/s with a sharp edge, ${Math.round(Edge.wireSpeed(square, Edge.areaOf(awg)))} with a blunt one`;
  return `EDGES, POINTS AND CUTTING

The game measures every corner of the finished shape: the angle between its two faces, how round it is, which way it leans when it moves. Nothing is a blade because you call it one. inspect lists what is sharp under EDGES, with what it does at your speed.

HOW ROUND THE CORNER IS comes from how it was made: sawn, milled or cut 0.35 mm, torch 0.8, cast 1.2, printed 0.25. By hand:
   {"do": "grind", "edge": "+y", "angle": 15, "both": true}               a wedge of 30°, 0.05 mm round. "grit": 220 makes it 0.02
   {"do": "hone", "edge": "+y"}                                            0.005 mm. Lovely in rubber and UHMW, gone after one hit on steel
Any later cut across an edge takes its sharpness with it. Harden after rough grinding, hone last.

HOW FAR 20 J ON 10 mm GO, edge of S7 at ${s7.hrc ?? 56} HRC
${table(M, s7, 20)}
A thin wedge goes in deepest and dies first. 30 to 45° is for aluminium and plastic, 60 to 75° for steel, 80 to 90° against hard plate. No edge cuts AR500 or hardened steel for long: go for what is behind it, round it or under it.

WHAT KILLS AN EDGE
   crushed      what it hit is about as hard as itself or harder. It is flat at once
   rolls over   too thin for a soft tool material: mild steel, aluminium, titanium edges below 40°
   chips        hard and brittle (carbide, D2 over 60 HRC) or a deep bite. A piece breaks out, and you see the gap
   worn         a little with every cut. Rubber and plastic hardly wear steel
The events and the report say it: "the edge of tooth_1 chipped on AR500 plate: 0.05 mm round before, 0.9 now". From 0.5 mm on it is a hammer.

TEETH THAT CUT OR THROW. A tooth digs in when it sinks as deep as its bite (closing speed x 60 / rpm / teeth), else it skids and both of you fly. A front that leans forward (rake) pulls itself in, one that leans back rides up. In soft metal a sharp hooked tooth takes out three times what a square one does and pushes you back less far; against hard plate the square one lives longer and throws better. So: throw with blunt and heavy, open up with sharp. A bar or a sickle that spins flat goes in like an axe: grind the long side that leads, on both arms, from the tip inwards. A blade that leans one way cuts one way round; the built-in driver turns it that way unless "reverse" says otherwise.

POINTS go through where faces only dent. A 30° spike with 5 kN behind it, held, goes into ${points(M)}. The same push on a flat of 20 x 30 mm leaves no mark on any of them. Once it is through, what sits behind the plate gets it. Pressing counts as much as hitting: jaws, a ram, a digger's teeth or your own weight leave the hole that the force makes, slowly and without a bang.

RUBBER, TYRES, HOSES, BELTS tear at an edge: ${f(Edge.slice(knife, M.rubber).push)} N for each mm of a sharp edge, ${f(Edge.slice(square, M.rubber).push)} of a square corner, and a blade drawn along itself (slanted, or a round disc) needs a fifth of that.
WIRES with nothing behind them swing away: ${wire(10)}; ${wire(22)}. Slower, and the tooth pulls the loop out of its joint. Tie yours down behind metal.`;
}
