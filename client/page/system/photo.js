// An agent asks for a photo of its own work, and an open page takes it in that agent's own room (house/booth.js), so that whoever watches sees
// nothing of it. When it can't be a true picture the answer is why not, and the server sends its drawing with that reason:
//   the bench is a few steps behind what was designed · from there one would look through a wall · a fight is on · there are no rooms to be seen
import { Vector3 } from 'three';
import { suits } from './metal.js';
import { benches, hear, net, state } from './state.js';

const FOV = 36, ROOM = 1.12, WAIT = 700, RAD = Math.PI / 180, INSIDE = 0.12, SHARP = 0.9;

export function photos(room, walls) {
  hear('photo', async ({ id, agent, rev, view: [az, el], box, w = 1000, h = 720 }) => {
    const no = (why) => net.send('photo', { id, no: why }), until = performance.now() + WAIT;
    try {
      if (!room.ready || room.out) return no(room.out ? 'nobody takes photos in the yard' : 'the page has no room to take it in');
      if (state.match?.phase === 'showing') return no('a fight is on');
      while ((benches[agent]?.rev ?? -1) < rev && performance.now() < until) await new Promise((go) => setTimeout(go, 60));
      const model = benches[agent]?.model, late = room.missing(agent).length, r = room.live.resident(agent);
      if (!model || !r) return no('there is nothing on the bench yet');
      if (late || benches[agent].rev < rev) return no(late ? `${late === 1 ? 'one part is' : `${late} parts are`} not on the bench yet` : 'the bench is not that far yet');
      // A missing picture looks like bare metal. Send the drawing with a reason instead of a misleading photograph.
      const ready = await Promise.race([suits(model), new Promise((go) => setTimeout(go, 1600, false))]);
      if (ready === false) return no('a picture on the robot was not ready in time');
      if (benches[agent]?.model !== model || room.out || room.live.resident(agent) !== r) return no('the bench changed while the picture was loading');
      const root = r.bench.robot(), { min, max } = box ?? model, high = Math.max(1.5, Math.min(88, el)) * RAD;
      root.updateWorldMatrix(true, false);
      const away = new Vector3(Math.cos(high) * Math.cos(az * RAD), Math.cos(high) * Math.sin(az * RAD), Math.sin(high)).transformDirection(root.matrixWorld);
      const corners = Array.from({ length: 8 }, (_, k) => new Vector3(...[0, 1, 2].map((j) => ((k >> j) & 1 ? max : min)[j] / 1000)).applyMatrix4(root.matrixWorld));
      const mid = corners.reduce((sum, c) => sum.add(c), new Vector3()).divideScalar(8), right = new Vector3(-away.y, away.x, 0).normalize(), up = new Vector3().crossVectors(away, right);
      const tall = Math.tan((FOV / 2) * RAD), wide = (tall * w) / h, d = new Vector3();
      const far = Math.max(0.12, ...corners.map((c) => { d.copy(c).sub(mid); return Math.max(Math.abs(d.dot(right)) / wide, Math.abs(d.dot(up)) / tall) * ROOM + d.dot(away); }));
      const eye = mid.clone().addScaledVector(away, far);
      if (eye.x < walls.x0 + INSIDE || eye.x > walls.x1 - INSIDE || eye.y > walls.y1 - INSIDE || eye.z > walls.h - INSIDE) return no('there is a wall in the way from there');
      const canvas = room.photograph(agent, { from: eye.toArray(), at: mid.toArray(), size: [w, h] });
      return canvas ? net.send('photo', { id, data: canvas.toDataURL('image/jpeg', SHARP).split(',')[1] }) : no('the page could not take it');
    } catch (e) {
      console.warn('No photo.', e);
      return no('the page could not take it');
    }
  });
}
