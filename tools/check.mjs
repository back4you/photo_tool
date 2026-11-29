import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

function collect(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === 'node_modules' || name === '.git' || name === 'icons') continue;
    const p = join(dir, name);
    if (statSync(p).isDirectory()) collect(p, out);
    else if (name.endsWith('.js') || name.endsWith('.mjs')) out.push(p);
  }
  return out;
}

const files = [...collect(join(root, 'src')), join(root, 'sw.js'), ...collect(join(root, 'tools'))];
let failed = 0;
for (const f of files) {
  const code = readFileSync(f, 'utf8');
  try {
    new vm.SourceTextModule(code, { identifier: f });
    console.log('OK   ', f.replace(root + '/', ''));
  } catch (e) {
    failed++;
    console.error('FAIL ', f.replace(root + '/', ''), '→', e.message);
  }
}
console.log(failed ? `\n${failed} Datei(en) fehlerhaft` : `\nAlle ${files.length} Dateien syntaktisch ok`);
process.exit(failed ? 1 : 0);
