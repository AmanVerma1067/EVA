#!/usr/bin/env node
// WITHOUT-EVA side of the two-laptop demo. Zero dependencies, Node >= 18.
// Runs each task N times with plain `claude -p` and the SAME flags as `eva demo --live`, and stores the RAW stdout
// of every run in baseline.json. `eva demo --live --baseline baseline.json` parses those raw streams with its own
// parser, so there is one parser and one formula for both machines.
// Usage: node scripts/baseline_without_eva.mjs [--repo .] [--tasks docs/demo/tasks.json] [--only id,id] [--runs 3] [--model m] [--out baseline.json] [--timeout-min 5]
import { spawnSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import os from 'node:os';
import path from 'node:path';

const argv = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = argv.indexOf(`--${name}`);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : dflt;
};
const repo = path.resolve(opt('repo', '.'));
const tasksFile = path.resolve(opt('tasks', 'docs/demo/tasks.json'));
const model = opt('model');
const runs = Number(opt('runs', '3'));
const out = path.resolve(opt('out', 'baseline.json'));
const timeoutMs = Number(opt('timeout-min', '5')) * 60_000;
if (!Number.isInteger(runs) || runs < 1) throw new Error('--runs must be a positive integer');

let tasks = JSON.parse(readFileSync(tasksFile, 'utf-8'));
const only = opt('only');
if (only) tasks = tasks.filter((t) => only.split(',').includes(t.id));

// Keep these flags identical to buildClaudeArgs() in core/evaluation/ClaudeStream.ts (everything after the prompt).
const flags = ['--output-format', 'stream-json', '--verbose', '--no-session-persistence', '--restricted', '--strict-mcp-config', '--disable-slash-commands', '--tools', 'Read,Grep,Glob', ...(model ? ['--model', model] : [])];

const run = (prompt) => {
  const r = spawnSync('claude', ['-p', prompt, ...flags], { cwd: repo, encoding: 'utf-8', timeout: timeoutMs, maxBuffer: 256 * 1024 * 1024, stdio: ['ignore', 'pipe', 'pipe'] });
  const stderr = r.error ? (r.error.code === 'ENOENT' ? 'claude CLI not found on PATH' : String(r.error.message)) : (r.stderr ?? '');
  return { stdout: r.stdout ?? '', exitCode: r.status, stderr: stderr.slice(-2000) };
};

const version = spawnSync('claude', ['--version'], { encoding: 'utf-8' }).stdout?.trim() || 'unknown';
const results = {};
let aborted = false;
for (const [i, t] of tasks.entries()) {
  results[t.id] = [];
  for (let r = 1; r <= runs && !aborted; r++) {
    process.stderr.write(`[task ${i + 1}/${tasks.length}] run ${r}/${runs} WITHOUT EVA: ${t.title}\n`);
    const res = run(t.prompt);
    results[t.id].push({ run: r, ...res });
    // Cheap check only to stop early on a dead login; the real parsing happens in `eva demo`.
    const resultLine = res.stdout.split('\n').reverse().find((l) => l.startsWith('{"type":"result"'));
    const failed = !resultLine || /"is_error":true/.test(resultLine);
    process.stderr.write(failed ? `    FAILED (see raw stdout/stderr in the file)\n` : `    ok\n`);
    if (failed && i === 0 && r === 1) {
      aborted = true;
      process.stderr.write('First run failed: run `claude`, then `/login`, and retry.\n');
    }
  }
}

const data = {
  kind: 'eva-baseline-without-eva',
  timestamp: new Date().toISOString(),
  model: model ?? 'claude default',
  machine: { hostHash: createHash('sha256').update(os.hostname()).digest('hex').slice(0, 8), os: `${os.type()} ${os.release()} ${os.arch()}`, cpu: os.cpus()[0]?.model ?? 'unknown', node: process.version, claude: version },
  flags,
  runs,
  results,
};
writeFileSync(out, JSON.stringify(data, null, 2));
process.stderr.write(`Wrote ${out}\n`);
if (aborted) process.exitCode = 1;
