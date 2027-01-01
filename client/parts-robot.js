// The parts page's robots: how dressed components look where they are used, and what happens to them in a fight.
// Data: node tools/parts-robot.mjs <name>, or all
//   parts.html?robot=<name>:<item id>:<view>:<mm>,…              several places on several robots, one picture for each
//   parts.html?robot[=<name>,<name>][&on=<item id>][&d=250][&views=three,top]    from d mm away from an item, or all of the robot
//   and: &old the same without display models beside it · &plain only without them · &cut every component sawn into · &burn=0.8 · &hit dents
//   · &spin=300 everything that turns, rad/s · &bare without the parts somebody designed · &aim=x,y,z mm from the middle
import { Vector3 } from 'three';
import { buildModel } from './look.js';

const VIEWS = { three: [-0.55, -0.72, 0.5], front: [0.9, -0.35, 0.3], corner: [0.72, -0.62, 0.42], back: [-0.9, 0.2, 0.4],
  plan: [0, -0.012, 1], left: [-0.1, 0.95, 0.35], right: [-0.1, -0.95, 0.3], top: [0.05, -0.25, 0.97], low: [0.8, -0.6, 0.1], under: [0.35, -0.5, -0.85] };

const menuOff = () => { document.getElementById('menu').style.display = 'none'; };
const load = async (name) => (await fetch(name ? `/parts-robots/${name}.json` : '/parts-robot.json')).json();

/** What was asked to happen to it */
function hurt(ask, built, model, cuts, bought) {
  if (ask.has('bare')) for (const s of built.states) if (!bought.has(s.id)) s.node.visible = false;
  if (ask.has('cut')) for (const c of cuts) built.updateMesh(c.item, c.mesh);
  if (ask.has('burn')) for (const s of built.states) built.burn(s.id, +ask.get('burn') || 0.8);
  if (ask.has('hit')) for (const s of built.states) for (let k = 0; k < 3; k++) built.mark(s.id,
    s.centre.clone().add(new Vector3(0.004 * k, -0.012, 0.01 * k)), new Vector3(0, 1, -0.3), 900);
  if (ask.has('spin')) {
    built.prepare(); for (const l of model.links) if (l.type === 'spin') built.setSpin(l.id, 0.7, +ask.get('spin') || 300);
  }
}

export async function show({ ask, renderer, scene, camera, table, say, light, photograph, host, shown, label }) {
  const names = ask.get('robot').split(','), views = (ask.get('views') ?? 'three').split(','), floor = table(),
    ways = ask.has('old') ? [true, false] : [ask.has('plain')], 
    jobs = names.flatMap((word) => ways.map((plain) => { const [name, on, view, far] = word.split(':'); return { name, plain, on, view, far }; })),
    wide = +ask.get('cols') || (jobs.length === 1 ? views.length : ways.length * views.length * (jobs.length > 6 ? 2 : 1)),
    rows = Math.ceil((jobs.length * views.length) / wide), w = host.clientWidth / wide, h = host.clientHeight / rows;
  scene.add(floor); renderer.setScissorTest(true);
  menuOff(); const lamps = light(0.5), told = []; let place = 0;
  for (const { name, plain, on: item, view: own, far } of jobs) {
    const { model, cuts } = await load(name); const bought = new Set(model.items.filter((i) => i.part).map((i) => i.id)); if (plain) for (const i of model.items) delete i.part;
    const began = performance.now(), built = buildModel(model), took = performance.now() - began, span = Math.hypot(...model.size) / 1000;
    hurt(ask, built, model, cuts, bought);
    const low = Math.min(...model.items.map((i) => built.byId.get(i.id)?.frame.min.z ?? 0)); built.group.position.z = -low / 1000;
    const target = item || ask.get('on') || '', on = built.byId.get(target.split('.')[0]), wire = target.includes('.') && model.wires.find((q) => q.from === target || q.to === target),
      port = wire && wire.ends?.[wire.from === target ? 0 : 1]?.at, focus = (port ? new Vector3().fromArray(port).multiplyScalar(0.001) : on ? on.centre.clone() : new Vector3().fromArray(model.com).multiplyScalar(0.001))
      .add(built.group.position).add(new Vector3(...(ask.get('aim') ?? '0,0,0').split(',').map((x) => x / 1000)));
    const d = (+far || +ask.get('d') || (on ? 250 : span * 1500)) / 1000;
    scene.add(built.group); built.update(0.016, { floor: low / 1000 }); shown(lamps, on || far || ask.has('d') ? Math.min(d * 0.8, span * 0.6) : span * 0.6);
    const looks = own ? [own] : views, placed = (view) => {
      const cam = camera({ aspect: w / h, fov: +(ask.get('fov') ?? 34), near: 0.004 });
      cam.position.fromArray(VIEWS[view] ?? VIEWS.three).normalize().multiplyScalar(d).add(focus); cam.lookAt(focus);
      cam.updateMatrixWorld(true); return cam;
    };
    // Levels are chosen while a picture is drawn, and near models are made a few in each picture
    for (let round = 0; round < 60; round++) {
      const cam = placed(looks[round % looks.length]);
      renderer.setViewport(0, 0, 8, 8); renderer.setScissor(0, 0, 8, 8); renderer.info.reset(); renderer.render(scene, cam);
      await new Promise((r) => setTimeout(r, 14));
    }
    const { calls, triangles } = renderer.info.render;
    told.push(`${model.name}${plain ? ' without display models' : ''}: built in ${Math.round(took)} ms, ${calls} draw calls with shadows, ${Math.round(triangles / 1000)}k triangles`);
    for (const view of looks) {
      const x = (place % wide) * w, y = Math.floor(place / wide) * h; place++; floor.visible = view !== 'under';
      photograph(placed(view), lamps, x, host.clientHeight - y - h, w - 2, h - 2, +(ask.get('count') ?? 10));
      if (jobs.length > 1) label(`${plain ? 'before: ' : ''}${model.name}${on ? `, ${target}` : ''}`, x + w / 2, y + h - 22);
    }
    if (jobs.length > 1) { built.group.removeFromParent(); built.dispose?.(); } else window.lab = { built, scene, renderer };
  }
  say.textContent = jobs.length > 1 ? '' : told[0]; console.log(told.join('\n'));
  document.title = 'ready';
}
