// A repair list belongs to one side of the final tape. The tape reader has already taken out every abandoned attempt.
// Keep only the last solid of a piece and the last positions of its cells. Dents and tears, unlike them, accumulate.
import { entire } from '../box/loss.js';
import { floats } from '../bytes.js';

const off = {
  bolts: 'bolts gave way', weld: 'weld broke', glue: 'came unstuck', cut: 'cut off',
  broke: 'broke off', burnt: 'burnt off', press: 'pulled out',
};
const plain = (id) => String(id).replaceAll('_', ' ');
const itemAt = (m, id) => m?.items?.find((x) => x.id === id);
const nameOf = (m, id) => itemAt(m, id)?.label ?? plain(id);

// Do not turn every shift of a body into a new repair. A panel bent when cells on its two sides turned differently.
function bent(cells) {
  for (let k = 7; k < cells.length; k += 7) {
    const dot = cells[k] * cells[0] + cells[k + 1] * cells[1] + cells[k + 2] * cells[2] + cells[k + 3] * cells[3];
    if (Math.abs(dot) < Math.cos(Math.PI / 360)) return true;
  }
  return false;
}

// A hit is attached to its own part, at the time it broke. For a group that tore away, the hit on the same
// machine in the same step can explain it. A motor burning out later gets just its own time.
function blow(hits, row, models, side) {
  const direct = (h) => {
    const id = h.on === side ? h.item : h.with;
    return id && (row.kind === 'item' ? id === row.id : row.ends?.includes(id));
  };
  // sendMeshes batches cuts for 0.1 s. Form also gives the interval over which a panel bent.
  const from = row.at - (row.why === 'cut' ? 0.103 : 0.011);
  const near = hits.filter((h) => h.t >= from && h.t <= row.t + 0.003);
  const through = near.filter((h) => h.by != null && h.on != null && h.t >= row.at - 0.011);
  const hit = near.filter(direct).sort((a, b) => b.J - a.J)[0] ??
    ((row.lost || row.form) && through.length === 1 ? through[0] : null);
  if (!hit) return;
  const withWhat = ['wall', 'floor'].includes(hit.how) ? hit.how : hit.by === side ? hit.item && nameOf(models[hit.on], hit.item)
    : models[hit.by] && hit.with ? nameOf(models[hit.by], hit.with) : null;
  row.hit = { t: hit.t, how: hit.how, J: hit.J, with: withWhat };
}

export function damageOf({ head, events, result }, side, fightId) {
  const model = head.robots[side], rows = new Map(), hits = [], forms = new Map(), fragments = new Set();
  const add = (id, why, t, rank, more = {}, kind = 'item', label = null) => {
    if (!id) return;
    const key = `${kind}:${id}`, row = rows.get(key) ?? { key, kind, id, label: label ?? nameOf(model, id), fightId };
    const { at = t, ...shape } = more;
    if (!row.rank || row.rank < rank) Object.assign(row, { why, t, at, rank });
    Object.assign(row, shape);
    rows.set(key, row);
  };
  function form(e) {
    function of(part) {
      if (fragments.has(part.body)) return null;
      const item = model.items[part.i];
      if (!item) return null;
      if (!forms.has(item.id)) forms.set(item.id, { id: item.id, grid: item.cells, dents: [], torn: [] });
      return forms.get(item.id);
    }
    const at = e.t - (e.ms ?? 0) / 1000;
    for (const part of e.items ?? []) {
      const f = of(part);
      if (!f) continue;
      f.cells = typeof part.cells === 'string' ? floats(part.cells) : part.cells;
      if (bent(f.cells)) add(f.id, 'bent', e.t, 2, { at });
    }
    for (const d of e.dents ?? []) {
      const f = of(d);
      if (!f) continue;
      f.dents.push(d);
      add(f.id, 'dented', e.t, 3, { at });
    }
    for (const s of e.torn ?? []) {
      const f = of(s);
      if (!f) continue;
      f.torn.push(s.seam);
      add(f.id, 'torn', e.t, 5, { at });
    }
  }

  for (const raw of events) {
    const e = raw.e === 'off' ? entire(raw, head.robots) : raw;
    if (e.e === 'hit' && (e.on === side || e.by === side)) hits.push(e);
    if (e.side !== side) continue;
    const id = e.item, t = e.t;
    switch (e.e) {
      case 'form': form(e); break;
      case 'cut': if (!fragments.has(e.body) && e.mesh) add(id, 'cut', t, 4, { mesh: e.mesh }); break;
      case 'split':
        fragments.add(e.body);
        add(id, 'split', t, 6, { fragment: e.mesh, ...(e.left && { mesh: e.left }) });
        break;
      case 'off':
        for (const item of e.items ?? []) add(item, off[e.why] ?? 'came off', t, 10, { lost: true });
        break;
      case 'hurt': add(id, `${e.part ?? ''} ${e.how ?? 'damaged'}`.trim(), t, 5); break;
      case 'chip': add(id, 'chipped', t, 2); break;
      case 'edge': add(id, `edge ${e.how}`, t, 2); break;
      case 'fire': add(id, 'caught fire', t, 8, { burnt: 1 }); break;
      case 'smoke': add(id, 'smoked', t, 1, { burnt: rows.get(`item:${id}`)?.burnt ?? 0.55 }); break;
      case 'dead':
        add(id, e.why === 'hit' ? 'stopped after a hit' : e.why ?? 'stopped', t, 7, /burn|melt/.test(e.why) ? { burnt: 1 } : {});
        break;
      case 'bolt': add(id, e.gone === 1 ? 'lost a bolt' : `lost ${e.gone} bolts`, t, 2, { bolt: e.items, left: e.left }); break;
      case 'track': if (e.off) add(id, 'track came off', t, 7, { lost: true }); break;
      case 'tyre': add(id, e.off ? 'tyre came off' : 'flat tyre', t, 6); break;
      case 'burst': add(id, 'burst', t, 6); break;
      case 'wire': {
        const wire = model.wires?.find((w) => w.id === e.id);
        const ends = wire && [wire.from, wire.to].map((end) => end.split('.')[0]);
        add(e.id, e.why ?? 'broken', t, 6, { ends, host: ends?.[0] }, 'wire', wire?.label ?? plain(e.id));
        break;
      }
      case 'clutch': {
        const clutch = itemAt(model, e.id) ?? itemAt(model, model.drives?.find((x) => x.id === e.id)?.clutch);
        if (clutch && e.why !== 'slips') add(clutch.id, e.why, t, 4, e.why === 'burnt' ? { burnt: 1 } : {});
        break;
      }
      case 'drive': {
        const d = model.drives?.find((x) => x.id === e.id);
        if (model.loops?.some((x) => x.drive === e.id) && /belt|chain/.test(e.why)) {
          add(e.id, e.why, t, 6, { host: d?.driven ?? d?.from }, 'loop', d?.label ?? plain(e.id));
        } else {
          const link = /^([\w-]+): /.exec(e.say ?? '')?.[1] ?? d?.to ?? e.id;
          const shaft = model.items.find((x) => model.links[x.link]?.id === link && x.kind === 'shaft');
          const piece = itemAt(model, e.id) ?? shaft ?? itemAt(model, d?.driven ?? d?.from);
          if (piece) add(piece.id, e.why ?? 'drive broken', t, 4);
        }
        break;
      }
    }
  }
  // The referee also records losses where the tape only says that a whole link let go.
  for (const l of result.stats?.[side]?.lost ?? []) add(l.item, off[l.why] ?? 'came off', l.t, 10, { lost: true });
  const list = [...rows.values()].filter((r) => r.kind !== 'item' || itemAt(model, r.id));
  for (const row of list) {
    if (row.kind === 'item') {
      const form = forms.get(row.id);
      if (form && (form.dents.length || form.torn.length || (form.cells && bent(form.cells)))) row.form = form;
    }
    if (row.rank > 1) blow(hits, row, head.robots, side);
  }
  return list.sort((a, b) => Number(!!b.lost) - Number(!!a.lost) || a.t - b.t);
}

// Only so many trays fit beside a machine. Keep the heaviest loose pieces in view, then any broken ends.
export function wreckage(view, rows, yard) {
  const parts = rows.filter((r) => r.kind === 'item' && view.items.has(r.id));
  const weight = (r) => view.items.get(r.id).of.mass ?? 0;
  const off = parts.filter((r) => r.lost).sort((a, b) => weight(b) - weight(a));
  const room = yard ? 10 : 4;
  const aside = new Set(off.slice(0, room));
  const bits = parts.filter((r) => r.fragment?.v).slice(0, Math.max(0, room - aside.size));
  const pieces = parts.filter((r) => !r.lost || aside.has(r)).map((r) => ({ ...view.items.get(r.id).of, damage: r }));
  const fragments = bits.map((r) => {
    const of = view.items.get(r.id).of;
    return { id: `chip:${of.id}`, kind: 'part', mesh: r.fragment, look: of.look, colour: of.colour,
      material: of.material, finish: of.finish, damage: { fightId: r.fightId, burnt: r.burnt } };
  });
  return { pieces, fragments };
}

// A repair is a difference between the physical things in front of the hands and the intact design they aim for.
// A broken component has its own identity even if all its dimensions are the same. Nothing writes into the model.
export function bringBack(stage, rows, { yard = false, wreck = wreckage(stage.view, rows, yard) } = {}) {
  const { shown } = stage, lost = new Set(), keep = new Map(wreck.pieces.map((of) => [of.id, of]));
  const remove = (t) => shown.apply({ set: 'gone', key: t.key });
  for (const row of rows) {
    const t = shown.get(row.key);
    if (!t) continue;
    if (row.kind !== 'item') { remove(t); continue; }
    if (row.lost) lost.add(row.id);
    const of = keep.get(row.id);
    if (!of) { remove(t); continue; }
    shown.apply({ set: 'of', key: t.key, of });
    if (row.lost) shown.apply({ set: 'to', key: t.key, at: 'tray' });
    if (row.bolt) {
      const fix = shown.kind('fix').find((f) => row.bolt.includes(f.of.a) && row.bolt.includes(f.of.b));
      if (fix) shown.apply({ set: 'fix', key: fix.key, n: Math.min(fix.n, row.left) });
    }
  }
  for (const of of wreck.fragments) shown.apply({ set: 'new', key: `item:${of.id}`, kind: 'item', id: of.id, of, at: 'tray' });
  for (const f of shown.kind('fix')) if (lost.has(f.of.a) || lost.has(f.of.b)) remove(f);
  for (const l of shown.kind('loop')) if (lost.has(l.of.driver) || lost.has(l.of.driven)) remove(l);
  for (const w of shown.kind('wire')) if ([w.of.from, w.of.to].some((end) => lost.has(end.split('.')[0]))) remove(w);
  shown.power = false;
  stage.repairWait = true;
}

export function mended(stage, row) {
  const { shown, view } = stage, thing = shown.get(row.key);
  if (!view[`${row.kind}s`]?.has(row.id)) return !thing && !shown.kind(row.kind).some((t) => t.id === row.id);
  if (!thing || thing.old || thing.of.damage || thing.at !== 'robot') return false;
  if (row.kind === 'wire') return thing.laid === 1 && thing.ends.every(Boolean);
  if (row.kind !== 'item') return true;
  for (const f of view.fixings.values()) {
    if ((f.a === row.id || f.b === row.id) && (shown.get(`fix:${f.id}`)?.n ?? 0) < f.n) return false;
  }
  return true;
}
