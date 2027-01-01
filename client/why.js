// Why somebody is being counted, after its name: 'Quoin has no power left'. The tape has the short words of the engine (sim/judge.js).
// For the page (page/screens/fight.js) and for the evening round the box (show/finish.js).
const WHY = { 'no power': 'has no power left', 'no signal': 'hears no orders any more', 'no drive': 'has nothing left that drives it', 'upside down': 'is upside down', 'on its side': 'is on its side', stuck: 'is stuck', 'not moving': 'does not move' };
const HAD = { 'no power': 'had no power left', 'no signal': 'heard no orders any more', 'no drive': 'had nothing left that drives it', 'upside down': 'was upside down', 'on its side': 'was on its side', stuck: 'was stuck', 'not moving': 'did not move any more' };

/** How it is with the one who is being counted, after its name: 'has no power left', 'lies on its back and does not get up' (a mech: howLies() in sim/judge.js). */
export const lies = (why, other = 'does not move') => (why?.startsWith('lies ') ? `${why} and does not get up` : WHY[why] ?? other);
/** The same when it is over. */
export const lay = (why, other = 'did not move any more') => (why?.startsWith('lies ') ? `lay ${why.slice(5)} and did not get up` : HAD[why] ?? other);
