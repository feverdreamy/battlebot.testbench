// Small things a workshop does without being asked, for parts made by a tool call and by a program alike.

// A laminate is as thick as its layers together, so nobody has to add them up
export function thickened(design, id, given) {
  const { material, thickness, make } = { ...design.parts[id], ...given };
  const layers = design.materials?.[material]?.layers;
  if (!layers || thickness || make) return given;
  return { ...given, thickness: layers.reduce((sum, layer) => sum + Number(layer.t ?? layer.thickness ?? 0), 0) };
}

// A component the agent made, as data: ports, shaft, mass, numbers
export function ownComponent(core, design, id) {
  const spec = Object.hasOwn(design.parts, id) ? design.parts[id] : null;
  if (!spec?.make) return null;
  return core.fabricate({ ...spec, id, materials: design.materials }).component ?? null;
}
