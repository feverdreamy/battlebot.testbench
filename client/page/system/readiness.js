// One word everywhere. Older servers have only the entry and activity.
export const readinessOf = (a) => !a ? null : a.readiness ?? (['invited', 'arriving', 'gone', 'fighting'].includes(a.status) ? null : a.status === 'ready' ? 'ready' : a.robotId ? 'entered' : 'building');
export const isReady = (a) => readinessOf(a) === 'ready';
export const labelOf = (a) => ({ building: 'Building', entered: 'Entered', ready: 'Ready' })[readinessOf(a)] ?? '';

const CHANGES = {
  paint: 'the finish', wire: 'the wiring', driver: 'the driving program', drive: 'the drive',
  link: 'a moving part', move: 'the layout', remove: 'the parts', item: 'the parts', part: 'a part',
};
export const changedWhat = (a) => a.changed && !isReady(a) ? CHANGES[a.changed.kind] ?? 'the design' : null;
export const whyOf = (a) => changedWhat(a) ? `Back at work. ${a.name} changed ${changedWhat(a)}.` : '';
