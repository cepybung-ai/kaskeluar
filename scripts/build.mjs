import { cp, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const www = path.join(root, 'www');

async function copy(from, to) {
  const destination = path.join(root, to);
  await mkdir(path.dirname(destination), { recursive: true });
  await cp(path.join(root, from), destination);
}

// Bootstrap CSS + JS lokal, tanpa CDN.
await copy('node_modules/bootstrap/dist/css/bootstrap.min.css', 'www/vendor/bootstrap/bootstrap.min.css');
await copy('node_modules/bootstrap/dist/js/bootstrap.bundle.min.js', 'www/vendor/bootstrap/bootstrap.bundle.min.js');

// Bootstrap Icons lokal beserta fontnya.
await copy('node_modules/bootstrap-icons/font/bootstrap-icons.min.css', 'www/vendor/bootstrap-icons/bootstrap-icons.min.css');
await copy('node_modules/bootstrap-icons/font/fonts/bootstrap-icons.woff', 'www/vendor/bootstrap-icons/fonts/bootstrap-icons.woff');
await copy('node_modules/bootstrap-icons/font/fonts/bootstrap-icons.woff2', 'www/vendor/bootstrap-icons/fonts/bootstrap-icons.woff2');

// Kode aplikasi + plugin Capacitor menjadi satu berkas.
await mkdir(path.join(www, 'js'), { recursive: true });
const result = await build({
  entryPoints: [path.join(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  legalComments: 'none',
  outfile: path.join(www, 'js/app.js'),
  logLevel: 'info',
});

if (result.errors.length) process.exit(1);
console.log('Build selesai: www/vendor dan www/js/app.js sudah diperbarui.');
