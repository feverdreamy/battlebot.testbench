// The doors to core/ and sim/. The main thread only takes the shelf: data and texts. The CAD kernel and the physics
// are opened in worker threads, because they are heavy and because they may fall over.
import fs from 'node:fs';

// What the main thread needs: the catalogue, the rules, the reference pages and an empty design.
export async function loadShelf() {
  const [catalogue, rules, limits, edit, cad, craft, make, { makeShop }] = await Promise.all([
    import('../core/catalog.js'), import('../core/rules.js'), import('../core/limits.js'), import('../core/edit.js'),
    import('../core/cad-prelude.js'), import('../core/craft.js'), import('../core/make.js'), import('../core/catalog/shop.js'),
  ]);
  const [{ take, storeWith }, { fitsFor }, { SHELVES }] = await Promise.all([import('../core/kits.js'), import('../core/adapters.js'), import('../core/catalog/yard.js')]);
  const shop = storeWith(catalogue.shop, fitsFor);                    // as core/index.js has it, which would bring the CAD kernel along
  // The data sheet of a component somebody made, laid out like those in the store
  const ownSheet = (id, spec, materials) => {
    const { component, notes } = make.design({ ...spec, id, name: spec.name ?? id }, materials);
    const { MATERIALS, COMPONENTS } = catalogue;
    return [makeShop({ MATERIALS, COMPONENTS: { ...COMPONENTS, [id]: { ...component, id } } })({ id }), ...notes].join('\n');
  };
  return {
    ...catalogue, SHELVES, shop, take, ownSheet, ...limits, CLASSES: rules.CLASSES, TOLERANCE: rules.TOLERANCE, DEFAULT_CLASS: rules.DEFAULT_CLASS, emptyDesign: edit.emptyDesign, nearest: edit.nearest,
    CAD_REFERENCE: cad.CAD_REFERENCE, CRAFT_REFERENCE: craft.CRAFT_REFERENCE, MAKE_REFERENCE: make.MAKE_REFERENCE,
  };
}

export async function loadCore() {
  const [core, pictures, geometry, tints] = await Promise.all([import('../core/index.js'), import('../core/draw.js'), import('../core/geometry.js'), import('../core/tints.js')]);
  await core.initCore();
  return { ...core, draw: pictures.draw, sheet: pictures.sheet, sight: pictures.sight, piecesByTint: pictures.piecesByTint, putAwayPaper: pictures.putAwayPaper, looksOf: tints.looksOf, meshOf: geometry.meshOf, wasm: geometry.wasm, wasmBytes: geometry.wasmBytes };
}

export async function loadSim() {
  const sim = await import('../sim/index.js');
  await sim.initSim();
  return sim;
}

// The pilot, or null while sim/brain.js isn't there: then sim/index.js lets every robot simply drive at the other
export async function loadBrains() {
  if (!fs.existsSync(new URL('../sim/brain.js', import.meta.url))) return null;
  const brains = await import('../sim/brain.js');
  await brains.initBrains();
  return brains;
}
