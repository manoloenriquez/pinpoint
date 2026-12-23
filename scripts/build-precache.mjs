// Lists every file the service worker must hold for the app to work offline.
import { createHash } from 'node:crypto';
import { readdirSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const root = new URL('..', import.meta.url).pathname;
const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)]));
const statics = walk(join(root, '.next/static'))
  .filter((f) => !f.endsWith('.map'))
  .map((f) => `/_next/static/${relative(join(root, '.next/static'), f).split(sep).join('/')}`)
  .sort();
const routes = ['/', '/bag', '/practice', '/dispersion', '/simulator', '/designer', '/history', '/settings'];
const files = [...routes, '/icon.svg', '/manifest.webmanifest', ...statics];
const version = createHash('sha256').update(files.join('\n')).digest('hex').slice(0, 12);
writeFileSync(join(root, 'public/precache-manifest.json'), JSON.stringify({ version, files }));
console.log(`Precache: ${files.length} files, version ${version}`);
