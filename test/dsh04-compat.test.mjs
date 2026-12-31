import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { version } from '../index.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));

test('DSH 0.4 compatibility: manifest, runtime version, and packaged local engine agree', () => {
  assert.equal(pkg.name, 'dsh-requirement-memory');
  assert.equal(pkg.version, '0.4.1');
  assert.equal(version, pkg.version);
  assert.equal(pkg.engines.dsh, '>=0.4.0-rc.2 <0.5.0');
  assert.equal(pkg.engines.node, '>=24.22.3');
  assert.equal(pkg.peerDependencies['dsh-better-sidebar'], '>=0.37.0');
  assert.equal(pkg.dsh.bundle.patch, './cordis.patch.yml');
  assert.equal(pkg.repository.url, 'https://github.com/666lao-si-ji/dsh-requirement-memory.git');
  for (const file of ['LICENSE', 'engine/context_vault.py', 'engine/requirements.txt', 'client.js', 'cordis.patch.yml']) {
    assert.ok(existsSync(join(root, file)), file + ' exists in repository');
    assert.ok(pkg.files.includes(file), file + ' is included in package manifest');
  }
});
