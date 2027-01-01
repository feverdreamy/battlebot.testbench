// Numbers that the server sends as text (base64 of 32 bit floats, little end first)
export function floats(base64) {
  const raw = atob(base64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Float32Array(bytes.buffer);
}
// … and of 32 bit whole numbers
export function ints(base64) { return new Uint32Array(floats(base64).buffer); }
// … and the other way round, for a mesh that is made here
export function text(numbers) {
  let raw = '';
  for (const byte of new Uint8Array(numbers.buffer, numbers.byteOffset, numbers.byteLength)) raw += String.fromCharCode(byte);
  return btoa(raw);
}
