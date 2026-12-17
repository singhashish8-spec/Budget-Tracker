// One ZIP layout for both builders. Android requires forward slashes.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { zipSync } from 'fflate';

export function zipDir(source, target) {
  const entries = Object.create(null);
  function visit(directory, prefix) {
    for (const file of readdirSync(directory, { withFileTypes: true }).sort((a,b) => a.name.localeCompare(b.name))) {
      const path = join(directory, file.name);
      const name = prefix + file.name;
      if (file.isDirectory()) visit(path, name + '/');
      else if (file.isFile()) entries[name] = readFileSync(path);
      else throw new Error('Unexpected non-file in web output');
    }
  }
  visit(source, '');
  if (!entries['index.html']) throw new Error('Missing web entry point');
  writeFileSync(target, zipSync(entries, { level: 9, mtime: new Date(2000, 0, 1) }));
}
