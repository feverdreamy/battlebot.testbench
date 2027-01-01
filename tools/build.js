// Bundles the pages into public/js, each under the name it has in client/, and the typeface into public/fonts.
//   node tools/build.js            once
//   node tools/build.js --watch    again whenever something changes
//   node tools/build.js --parts rolling    only the parts page, with only that family (client/parts/rolling.js) in it, for parts.html?only=rolling.
//                                          It works while somebody else's file is half written
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

// One list for everybody, a line for each owner. client/page is not in it, it has a build of its own (tools/page.mjs). What is not there is left out.
// A thread is fetched by its address (client/threads.js) and has to land in public/js/ under the name it has here
const THREADS = [
  'sound/worker.js', 'sound/worklet.js',                              // the two of the sound,
  'crew/port/tailor.js',                                              // the one that sews bodies,
  'fight/shaper.js',                                                  // the one that makes cut surfaces before they are seen,
  'big/cutting.js',                                                   // the one that cuts bent sheet into finer triangles
];
// Pages for trying one thing alone, each beside its public/*.html. Whoever plays gets none of them (tools/setup.mjs)
const LABS = [
  'lab.js', 'fun/lab.js', 'parts-lab.js', 'sound-lab.js', 'house-lab.js', 'shop.js', 'moving-bench.js', 'yard/lab.js', 'show-lab.js', 'pilot-lab.js',
];

const root = fileURLToPath(new URL('..', import.meta.url));
const at = (...parts) => path.join(root, ...parts);

function copyFonts(to) {
  const from = at('node_modules/@fontsource/national-park/files');
  fs.mkdirSync(to, { recursive: true });
  const wanted = fs.readdirSync(from).filter((name) => /-latin(-ext)?-\d+-normal\.woff2$/.test(name));
  for (const name of wanted) fs.copyFileSync(path.join(from, name), path.join(to, name));
  fs.copyFileSync(path.join(from, '../LICENSE'), path.join(to, 'LICENSE'));           // the licence of the typeface goes where the typeface goes
  return wanted.length;
}

// Fonts and pictures named in the CSS are served as they are, from public/
const options = (entries, js = at('public/js')) => ({
  entryPoints: entries, outdir: js, outbase: at('client'), bundle: true, format: 'esm', target: 'es2023', minify: !process.argv.includes('--watch'),
  sourcemap: true, legalComments: 'none', external: ['/fonts/*', '/img/*', 'fonts/*'], logLevel: 'warning',
  loader: { '.woff2': 'file', '.woff': 'file', '.glsl': 'text', '.svg': 'text', '.png': 'dataurl' },
});

const FAMILIES = ['drive', 'power', 'rolling', 'moving', 'gas'];

async function buildParts(only) {
  if (!FAMILIES.includes(only)) throw new Error(`--parts needs one of ${FAMILIES.join(', ')}.`);
  const others = { name: 'others', setup(run) {                  // the other families have nothing in them
    run.onLoad({ filter: new RegExp(`[\\\\/]parts[\\\\/](${FAMILIES.filter((f) => f !== only).join('|')})\\.js$`) }, () => ({ contents: 'export const ids = {}, forms = {}, kinds = {};', loader: 'js' }));
  } };
  const started = performance.now();
  await esbuild.build({ ...options({ [`only-${only}`]: at('client/parts-lab.js') }), sourcemap: false, plugins: [others] });
  console.log(`Built only-${only}.js in ${Math.round(performance.now() - started)} ms. Look at it with parts.html?only=${only}&…`);
}

// to: another folder than public/. labs: false leaves out the pages for trying things and the maps back to the sources
export async function build({ to = at('public'), labs = false } = {}) {
  const parts = process.argv.indexOf('--parts');
  if (parts > 0) { await buildParts(process.argv[parts + 1]); return; }
  const entries = [...THREADS, ...(labs ? LABS : [])].map((file) => at('client', file)).filter((file) => fs.existsSync(file));
  if (!entries.length) throw new Error('There is nothing in client/ to build.');
  const js = path.join(to, 'js'), fonts = copyFonts(path.join(to, 'fonts'));
  if (process.argv.includes('--watch')) {
    const context = await esbuild.context(options(entries));
    await context.watch();
    console.log('Watching client/ for changes.');
    return;
  }
  const started = performance.now();
  await esbuild.build({ ...options(entries, js), ...(labs ? {} : { sourcemap: false }) });
  // the page itself comes in pieces, so that its first picture waits only for what it needs: it has a build of its own
  if (fs.existsSync(at('tools/page.mjs'))) await (await import('./page.mjs')).buildPage({ minify: true, to: path.join(js, 'page') });
  const made = fs.readdirSync(js).filter((name) => /\.(js|css)$/.test(name));
  const sizes = made.map((name) => `${name} ${Math.round(fs.statSync(path.join(js, name)).size / 1024)} kB`);
  console.log(`Built ${sizes.join(', ') || 'the page'} and ${fonts} font files in ${Math.round(performance.now() - started)} ms.`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
