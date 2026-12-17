import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';

const dist = path.resolve('dist');
const html = await readFile(path.join(dist, 'index.html'), 'utf8');
assert.match(html, /http-equiv="Content-Security-Policy"/, 'public page must ship a CSP');
assert.match(html, /default-src 'self'/, 'CSP must default to same-origin');
assert.match(html, /object-src 'none'/, 'CSP must block plugin content');
assert.match(html, /script-src 'self'/, 'CSP must restrict scripts to same-origin');
assert.match(html, /strict-origin-when-cross-origin/, 'referrer policy must be present');
assert.match(html, /xtchvetdluriblzyknhp\.supabase\.co/, 'CSP must allow the production Supabase API only');

async function walk(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await walk(full));
    else if (/\.(?:html|js|mjs|json)$/.test(entry.name)) files.push(full);
  }
  return files;
}

const forbidden = [
  /SUPABASE_SERVICE_ROLE_KEY/,
  /sb_secret_[A-Za-z0-9_-]{16,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];
for (const file of await walk(dist)) {
  const source = await readFile(file, 'utf8');
  for (const pattern of forbidden) {
    assert.doesNotMatch(source, pattern, `possible server secret found in built asset: ${file}`);
  }
}
console.log('Security artifact verification passed.');
