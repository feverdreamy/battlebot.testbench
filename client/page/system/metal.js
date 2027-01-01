// How things really look (client/look.js, with every form in client/parts) is a third of the whole page, and the first picture is lines only. It
// comes when the first part is to be shown in metal.
//   await metals() → the module      made() → the module, or null while it is on its way
//   await suits(model)               what a robot wears only for looks (client/fun), where it wears something, and the pictures that are on it.
//                                    suit() → that module, or null
let asked = null, look = null;
export const metals = () => (asked ??= import('../../look.js').then((m) => (look = m), (e) => { asked = null; throw e; }));
export const made = () => look;

let sewn = null, fun = null;
export async function suits(model) {
  if (!model?.looks?.length) return null;
  const m = await (sewn ??= import('../../fun/index.js').then((m) => (fun = m), (e) => { sewn = null; throw e; }));
  return await m.pictured(model.looks) ? m : false;            // the model can still be dressed while a late picture comes
}
export const suit = () => fun;
