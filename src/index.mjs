import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { runWatch } from './workflow.mjs';

const { values } = parseArgs({ options: {
  root: { type: 'string' }, 'run-id': { type: 'string' },
  resume: { type: 'string' }, 'stop-after-check': { type: 'boolean' },
} });
const id = values.resume ?? values['run-id'] ?? crypto.randomUUID();
if (!/^[a-zA-Z0-9_-]+$/u.test(id)) throw new Error('Invalid run ID');
if (values.resume && (values.root || values['run-id'] || values['stop-after-check'])) {
  throw new Error('Use --resume <id> alone');
}
const runs = join(import.meta.dirname, '../runs');
mkdirSync(runs, { recursive: true });
console.log(`Run: ${id}`);
console.log(await runWatch({
  dir: join(runs, id), root: values.root ?? '.', resume: Boolean(values.resume),
  stopAfterCheck: values['stop-after-check'],
}));
