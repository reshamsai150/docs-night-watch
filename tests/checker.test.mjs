import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { checkReadmes } from '../src/link-checker.mjs';

function fixture(t, markdown) {
  const root = mkdtempSync(join(tmpdir(), 'night-watch-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, 'docs'));
  writeFileSync(join(root, 'docs', 'ReadMe.md'), markdown);
  return root;
}

function run(root) {
  const script = join(import.meta.dirname, '../src/link-checker.mjs');
  return spawnSync(process.execPath, [script, root], { encoding: 'utf8' });
}

test('sample CLI reports only the missing file and exits 1', () => {
  const result = run(join(import.meta.dirname, '../samples'));
  assert.equal(result.status, 1, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), [{ readme: 'README.md', target: './missing.md' }]);
});

test('resolves from each README and preserves the original missing target', t => {
  const root = fixture(t, '[ok](../my%20file.md?q=1#part) [also ok](<../my file.md>) [bad](sub(a).md#x "Title")');
  writeFileSync(join(root, 'my file.md'), '');
  writeFileSync(join(root, 'other.md'), '[ignored](bad.md)');
  assert.deepEqual(checkReadmes(root), [{ readme: 'docs/ReadMe.md', target: 'sub(a).md#x' }]);
});

test('clean scan ignores code, external links, anchors and absolute paths', t => {
  const root = fixture(t, [
    '[web](https://example.org) [mail](mailto:a@example.org) [top](#top) [root](/root)',
    '`[inline](missing)`', '```md', '[example](missing)', '```', '[folder](../docs/)',
  ].join('\n'));
  const result = run(root);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), []);
});

test('literal percent signs do not interrupt scanning multiple READMEs', t => {
  const root = fixture(t, '[bad](100%.md)');
  writeFileSync(join(root, 'README.md'), '[missing](other.md)');
  assert.deepEqual(checkReadmes(root).map(item => item.target).sort(), ['100%.md', 'other.md']);
});
