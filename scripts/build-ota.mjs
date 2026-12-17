// Assembles the GitHub Pages payload for the over-the-air updater.
// Assumes `dist/` has already been built (npm run build). Produces a `_site/`
// folder containing:
//   • budget-tracker-web-<version>.zip  (the web bundle, contents at zip root)
//   • latest.json                       ({ version, checksum, url }) — the "signpost" the app polls
//
// The CI workflow uploads `_site/` to GitHub Pages, so the app can finally find
// the update at https://<owner>.github.io/<repo>/latest.json.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { zipDir } from './zip-web.mjs';

const PAGES_BASE = 'https://singhashish8-spec.github.io/Budget-Tracker';


const version = readFileSync('web-version.txt', 'utf8').trim();
const zipName = `budget-tracker-web-${version}.zip`;

mkdirSync('_site', { recursive: true });
console.log(`▶ Zipping dist/ → _site/${zipName}`);
await zipDir('dist', `_site/${zipName}`);

const checksum = createHash('sha256').update(readFileSync(`_site/${zipName}`)).digest('hex');
const manifest = { channel: "original", version, checksum, url: `${PAGES_BASE}/${zipName}` };
writeFileSync('_site/latest.json', JSON.stringify(manifest, null, 2));

console.log(`✅ OTA payload ready in _site/ (version ${version})`);
console.log(`   latest.json → ${manifest.url}`);
