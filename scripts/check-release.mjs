import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { validManifest, isNewerVersion } from '../src/services/liveUpdate.js';

const [priorPath, candidatePath] = process.argv.slice(2);
const prior = JSON.parse(readFileSync(priorPath));
const candidate = JSON.parse(readFileSync(candidatePath));
if (!validManifest(candidate) || !isNewerVersion(candidate.version, prior.version)) {
  throw new Error('Release requires a valid manifest and a version higher than the published version');
}
const zip = readFileSync(join(dirname(candidatePath), new URL(candidate.url).pathname.split('/').pop()));
if (createHash('sha256').update(zip).digest('hex') !== candidate.checksum) {
  throw new Error('Candidate ZIP checksum mismatch');
}
