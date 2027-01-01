// Pictures that agents brought themselves (own-picture), as the graphics card has them. The server keeps the files (server/decals.js) and gives them to
// this page only. Each is fetched once, made no larger than anybody can see, and shared by all who wear it.
//
//   slotOf(id)          → { value }: a uniform with the picture in it. Until it is there it is see-through, so nothing wrong is ever shown
//   pictured(looks, ms) → Promise of true when all pictures are there, false if one failed or time ran out
//
// Why it is a uniform by itself: a surface may have no more than 16 pictures, and the look material uses them up (material.js). A decal has no use for
// the lamps of a screen, so its picture stands in their place, in a material that is the same in everything else. That way the graphics card has made
// the program for it long before the first picture is stuck on.
import { ClampToEdgeWrapping, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RGBAFormat, Texture } from 'three';

const WIDEST = 1024, KEPT = 32;                             // dots on its longer side, and how many stay when nobody has asked for them for a while
const one = (...rgba) => { const t = new DataTexture(Uint8Array.from(rgba), 1, 1, RGBAFormat); t.needsUpdate = true; return t; };
const NOTHING = one(0, 0, 0, 0), SHEET = one(240, 239, 233, 255);          // SHEET: what has no picture any more is a sheet of white vinyl
const known = new Map();                                    // id → { slot, ready }, the last one that was asked for at the end

async function load(id) {
  const reply = await fetch(`/decal/${id}`);
  if (!reply.ok) throw new Error(`the answer was ${reply.status}`);
  let map = await createImageBitmap(await reply.blob(), { premultiplyAlpha: 'premultiply', colorSpaceConversion: 'default' });
  const k = WIDEST / Math.max(map.width, map.height);
  if (k < 1) {
    const whole = map;
    map = await createImageBitmap(whole, { resizeWidth: Math.max(1, Math.round(whole.width * k)), resizeHeight: Math.max(1, Math.round(whole.height * k)), resizeQuality: 'high', premultiplyAlpha: 'premultiply' });
    whole.close();
  }
  return Object.assign(new Texture(map), { colorSpace: NoColorSpace, flipY: false, generateMipmaps: true, minFilter: LinearMipmapLinearFilter, magFilter: LinearFilter, wrapS: ClampToEdgeWrapping, wrapT: ClampToEdgeWrapping, anisotropy: 8, needsUpdate: true });
}

function pictureOf(id) {
  let it = known.get(id);
  known.delete(id);
  if (!it || it.slot.value === SHEET) {
    // Retry in the same slot. A machine already wearing the sheet gets its picture as soon as it arrives.
    it ??= { slot: { value: NOTHING } };
    it.slot.value = NOTHING;
    it.ready = load(id).then((texture) => { it.slot.value = texture; return true; }, (error) => {
      console.warn(`The picture ${id} did not come: ${error.message}`);
      it.slot.value = SHEET;
      return false;
    });
  }
  known.set(id, it);
  // One that is let go although somebody still wears it is only sent to the graphics card once more
  for (const [old, { slot }] of known) { if (known.size <= KEPT) break; known.delete(old); if (slot.value !== NOTHING && slot.value !== SHEET) slot.value.dispose(); }
  return it;
}

export const slotOf = (id) => pictureOf(id).slot;
export async function pictured(looks, ms = 2500) {
  const ids = new Set((looks ?? []).map((look) => look.art?.picture?.id).filter(Boolean));
  if (!ids.size) return true;
  let timer;
  const all = Promise.all([...ids].map((id) => pictureOf(id).ready)).then((ready) => ready.every(Boolean));
  try { return await Promise.race([all, new Promise((go) => { timer = setTimeout(go, ms, false); })]); }
  finally { clearTimeout(timer); }
}
