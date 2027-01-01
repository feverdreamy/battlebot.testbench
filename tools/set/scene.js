import { aisle } from './aisle.js';
import { Stage } from './kit.js';
import { AISLE } from './plan.js';
import { beside, room } from './room.js';

export function buildSet() {
  const s = new Stage();
  if (AISLE) aisle(s); else { room(s); beside(s); }
  return s;
}
