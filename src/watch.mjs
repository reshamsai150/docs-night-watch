import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { runSchedule, schedules, timing } from './schedule.mjs';
import { parseArgs } from 'node:util';
import { runWatch } from './workflow.mjs';

const { values } = parseArgs({ options: {
  'dry-run': { type: 'boolean' }, 'six-hour': { type: 'boolean' },
  root: { type: 'string' }, 'run-id': { type: 'string' }, resume: { type: 'string' },
} });
const modes = Object.keys(schedules).filter(key => values[key]);
if (values.resume !== undefined ? Object.keys(values).length !== 1 : modes.length !== 1 || !values.root) {
  throw new Error('Use --dry-run or --six-hour with --root <folder>, or --resume <id> alone');
}
const id = values.resume ?? values['run-id'] ?? crypto.randomUUID();
if (!/^[a-zA-Z0-9_-]+$/u.test(id)) throw new Error('Invalid run ID');
const parent = join(import.meta.dirname, '../runs');
const dir = join(parent, id);
const journal = join(dir, 'scans.jsonl');
const stateFile = join(dir, 'schedule.json');
const read = file => JSON.parse(readFileSync(file, 'utf8'));

function save(file, text) {
  writeFileSync(`${file}.tmp`, text);
  renameSync(`${file}.tmp`, file);
}

function openSchedule() {
  if (values.resume) return read(stateFile);
  mkdirSync(parent, { recursive: true });
  mkdirSync(dir);
  const state = { mode: modes[0], root: resolve(values.root), start: Date.now(), next: 0 };
  save(stateFile, JSON.stringify(state));
  return state;
}

function records() {
  if (!existsSync(journal)) return [];
  return readFileSync(journal, 'utf8').trim().split('\n').map(line => JSON.parse(line));
}

function handover(state) {
  const rows = records();
  const scans = rows.filter(row => row.event === 'completed');
  const last = scans.at(-1);
  const lines = [
    `# Docs Night Watch — ${id} (${state.mode})`,
    `Root: ${state.root}`,
    `UTC: ${rows[0].time} to ${rows.at(-1).time}`,
    `Completed: ${scans.length}/${schedules[state.mode].count}; failed attempts: ${rows.filter(r => r.event === 'failed').length}; missed slots: ${rows.filter(r => r.event === 'missed').length}.`,
    `Last event: ${rows.at(-1).event}. Elapsed: ${rows.at(-1).elapsedMs ?? Date.parse(rows.at(-1).time) - state.start} ms.`,
  ];
  if (last) {
    lines.push(`Latest scan #${last.scan}: ${last.findings.length} broken relative links.`);
    for (const finding of last.findings.slice(0, 10)) lines.push(`- ${finding.readme} → ${finding.target}`);
    if (last.findings.length > 10) lines.push('See scans.jsonl for all findings.');
  }
  const text = lines.join('\n\n') + '\n';
  save(join(dir, 'handover.md'), text);
  return text;
}

function record(event, scan, details = {}) {
  const row = { ...timing(schedule.start), event, scan, ...details };
  appendFileSync(journal, `${JSON.stringify(row)}\n`);
  console.log(row.time, event, scan, `elapsed=${row.elapsedMs}ms`);
}

async function executeScan(state, scan) {
  const path = join(dir, `scan-${scan}`);
  const resume = existsSync(join(path, 'checkpoint.json'));
  record(resume ? 'resumed' : 'started', scan);
  try {
    // A stop before the first Omega checkpoint leaves no resumable state.
    if (!resume && existsSync(path)) renameSync(path, `${path}-incomplete-${Date.now()}`);
    await runWatch({ dir: path, root: state.root, resume });
    record('completed', scan, { findings: read(join(path, 'findings.json')) });
  } catch (error) {
    record('failed', scan, { error: error.message });
    handover(state);
    if (state.mode === 'dry-run') throw error;
    console.error(`Scan ${scan} failed: ${error.message}`);
    process.exitCode = 1;
  }
}

async function watch(state) {
  // A completed journal entry may have landed just before a process stop.
  const done = new Set(records().filter(r => ['completed', 'missed'].includes(r.event)).map(r => r.scan));
  await runSchedule(state, done, {
    scan: number => executeScan(state, number),
    missed: number => record('missed', number),
    checkpoint() {
      save(stateFile, JSON.stringify(state));
      handover(state);
    },
    finish(count) {
      if (records().at(-1)?.event !== 'finished') record('finished', count);
    },
  });
  console.log(handover(state));
}

console.log(`Run: ${id}`);
const schedule = openSchedule();
await watch(schedule);
