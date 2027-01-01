// Builds the page (client/page) into public/js/page. The screens and the live house are pieces of their own, so that the first picture only waits
// for what it needs. node tools/page.mjs, or buildPage() from tools/build.js.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { rm } from 'node:fs/promises';
import * as esbuild from 'esbuild';

const root = fileURLToPath(new URL('..', import.meta.url)), at = (...p) => path.join(root, ...p);
export async function buildPage({ minify = true, to = at('public', 'js', 'page') } = {}) {
  await rm(to, { recursive: true, force: true });
  const out = await esbuild.build({
    entryPoints: [at('client', 'page', 'main.js')], outdir: to, entryNames: '[name]', chunkNames: 'part-[hash]', assetNames: '[name]-[hash]',
    bundle: true, splitting: true, format: 'esm', target: 'es2022', minify, sourcemap: false, metafile: true, external: ['/fonts/*', '/look/*', '/sounds/*'], logLevel: 'error', loader: { '.glsl': 'text' },
  });
  return Object.fromEntries(Object.entries(out.metafile.outputs).map(([f, o]) => [path.basename(f), o.bytes]));
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const from = performance.now(), sizes = await buildPage({ minify: !process.argv.includes('--plain') });
  console.log(Object.entries(sizes).map(([f, n]) => `${f} ${(n / 1024).toFixed(0)} kB`).join('\n'), `\nbuilt in ${Math.round(performance.now() - from)} ms`);
}
