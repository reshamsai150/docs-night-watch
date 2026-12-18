import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { localModel, runWatch } from '../src/workflow.mjs';

test('resume uses saved findings and never repeats completed work', async t => {
  const base = mkdtempSync(join(tmpdir(), 'watch-resume-'));
  t.after(() => rmSync(base, { recursive: true, force: true }));
  const dir = join(base, 'run');
  const read = name => readFileSync(join(dir, name), 'utf8');
  const summary = 'README.md links to missing ./missing.md.';
  let calls = 0;
  const model = localModel(async (url, init) => {
    calls++;
    assert.equal(String(url), 'http://127.0.0.1:11434/api/chat');
    const request = JSON.parse(init.body);
    assert.equal(request.model, 'llama3.2:3b');
    assert.ok(JSON.stringify(request.messages).includes('./missing.md'));
    const response = { model: request.model, message: { role: 'assistant', content: summary }, done: true };
    return Response.json(response);
  });
  await runWatch({ dir, model, root: join(import.meta.dirname, '../samples'), stopAfterCheck: true });
  assert.equal(calls, 0);
  assert.equal(existsSync(join(dir, 'summary.txt')), false);
  assert.deepEqual(JSON.parse(read('checkpoint.json')).nextNodeIds, ['summarize']);
  assert.equal(await runWatch({ dir, resume: true, model }), summary);
  assert.equal(read('summary.txt').trim(), summary);
  assert.equal(await runWatch({ dir, resume: true, model }), summary);
  assert.equal(calls, 1);
  const events = read('events.jsonl').trim().split('\n').map(line => JSON.parse(line));
  assert.equal(events.filter(e => e.event === 'checker_started').length, 1);
  assert.ok(events.every(e => Number.isFinite(Date.parse(e.time))));
});
