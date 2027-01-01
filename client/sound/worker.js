// Works out sounds on a thread of its own, so that the picture never waits for them. In: { n, name, told, sr } or { n, echo, sr }.
// { put } and { keep } are recordings that come and go, see files.js.
import { make } from './shots.js';
import { echo } from './rooms.js';
import * as noises from '../box/noises.js';
import { Shelf, smooth } from './files.js';

const shelf = new Shelf();

onmessage = async ({ data }) => {
  const { n, sr } = data;
  if (data.put) { shelf.put(data.put); return; }
  if (data.keep) { shelf.keep(data.keep); return; }
  try {
    const made = data.echo ? {
      sr, channels: echo(data.echo, sr)
    } : data.crowd ? { sr, channels: await noises.people(sr, data.crowd) } : make(data.name, data.told, sr, undefined, shelf);
    if (sr > 48000) smooth(made);
    // none: only a recording could do it
    postMessage({ n, ...made }, made?.channels.map((x) => x.buffer) ?? []);
  } catch (error) {
    postMessage({ n, error: `${data.name ?? data.echo ?? data.crowd}: ${error?.message ?? error}` });
  }
};
