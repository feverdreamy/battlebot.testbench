// Takes the picture for reflections out of the card (tools/set/shine.js keeps it in a file): the bare room as a cube with all its
// steps of blur, as base64 of half floats. Only for shop.html?shine.
const SIZE = 256, BARE = { lit: 1, wall: '#cfa28f', own: '#a9805c', felt: '#8d9a92' };      // colours between those of all rooms: they share the picture

export function takeShine({ set, light, renderer, house, studio }) {
  studio.visible = false; house.only(); set.root.visible = true;
  house.rooms[0].fade.fill(1); house.turnToRoom({ ...house.rooms[0], ...BARE });
  set.lamps.uniforms.uLit.value = 4; set.lamps.uniformsNeedUpdate = true;
  const { texture } = light.capture([], SIZE), levels = texture.mipmaps.length;
  return { size: SIZE, levels, half: base64(readCube(renderer, texture, levels)) };
}

function readCube(renderer, texture, levels) {
  const gl = renderer.getContext(), own = renderer.properties.get(texture).__webglTexture, all = [];
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  for (let l = 0; l < levels; l++) for (let face = 0; face < 6; face++) {
    const w = SIZE >> l, half = new Uint16Array(w * w * 4);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_CUBE_MAP_POSITIVE_X + face, own, l);
    gl.readPixels(0, 0, w, w, gl.RGBA, gl.HALF_FLOAT, half); all.push(new Uint8Array(half.buffer));
  }
  return all;
}

function base64(all) {
  let text = '';
  for (const bytes of all) for (let k = 0; k < bytes.length; k += 32768) text += String.fromCharCode(...bytes.subarray(k, k + 32768));
  return btoa(text);
}
