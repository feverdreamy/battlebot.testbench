// A removed item gets a temporary key while its replacement is made.
// The takeoff job retains off:<original id> for the whole action.
export function repairOf(rows, act, effects, task) {
  if (act.act === 'place' && rows.some((r) => !r.done && r.key === act.key)) return 'repair_seat';
  if (!rows.some((r) => !r.done && task.keys?.includes('off:' + r.id))) return;
  if (act.act === 'unbolt') return 'repair_unbolt';
  if (act.act === 'remove' && effects.some((e) => e.at === 'hands')) return 'repair_pry';
}
