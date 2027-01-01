// While a fight between large machines is on nobody sees the bays, and each of them holds a whole machine once more. They let go of it for that time
// and make it again afterwards, piece by piece.
//
//   rests.join(bay)      a bay with rests(): let go, and wakes(): make it again. It may be asked for either at any time
//   rests.begin()        the box needs the room     rests.end()   it is gone. A moment later, as the next round may follow at once
const bays = new Set(), SOON = 1200;
let on = false, later = 0;

export const rests = {
  get on() { return on; },
  join(bay) { bays.add(bay); if (on) bay.rests(); },
  leave(bay) { bays.delete(bay); },
  begin() { clearTimeout(later); if (on) return; on = true; for (const bay of bays) bay.rests(); },
  end() { if (!on) return; clearTimeout(later); later = setTimeout(() => { on = false; for (const bay of bays) bay.wakes(); }, SOON); },
};
