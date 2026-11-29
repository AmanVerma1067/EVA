/** `eva create "<request>" [--dir path] [--model m] [--run-tests]`: build one project with EVA, then report exact counts. */
import * as os from 'node:os';
import * as path from 'node:path';
import { createProject, BuildAbort } from './BuildComparison.js';
import { parseFlags } from './DemoCli.js';
import type { ClaudeRunner } from './DemoComparison.js';

/** "Build a simple calculator web page" -> "build-a-simple-calculator-web-page" (first 6 words). */
const slug = (text: string): string =>
  text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').slice(0, 6).join('-') || 'project';

const defaultDir = (request: string): string =>
  path.join(process.env.EVA_PROJECTS_DIR ?? path.join(os.homedir(), 'EVA-projects'), `${slug(request)}-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`);

const yesNo = (v: boolean): string => (v ? 'yes' : 'no');

export async function runCreateCli(args: string[], runner?: ClaudeRunner): Promise<number> {
  const { positional, flags } = parseFlags(args);
  const request = positional.join(' ').trim();
  if (!request) {
    console.error('Usage: eva create "<what to build>" [--dir path] [--model m] [--run-tests]');
    return 2;
  }
  const dir = path.resolve(typeof flags.dir === 'string' ? flags.dir : defaultDir(request));
  const say = (l: string) => void process.stderr.write(`${l}\n`);
  try {
    const { result: r, warning } = await createProject(request, {
      dir, model: typeof flags.model === 'string' ? flags.model : undefined, runTests: flags['run-tests'] === true, onProgress: say, runner,
    });
    if (warning) say(`WARNING: ${warning}`);
    if (!r.valid) {
      console.error(`Claude Code run failed: ${r.invalidReason ?? 'unknown reason'}`);
      return 1;
    }
    const d = r.dir;
    const t = d.tests;
    console.log(`\nCreated ${d.fileCount} file(s), ${d.totalLines} lines, in ${dir}`);
    for (const f of d.files) console.log(`  ${f}`);
    console.log(`Model ${r.servedModel} | ${(r.timeMs / 1000).toFixed(1)} s | ${r.tokensAllModels.toLocaleString()} tokens | $${r.costUsd.toFixed(4)} (all reported by Claude Code)`);
    console.log(`README ${yesNo(d.readme)} | .gitignore ${yesNo(d.gitignore)} | test file ${yesNo(d.testFile)} | CDN links ${d.cdnUrls.length} | inline handlers ${d.inlineHandlers}`);
    if (t) console.log(`node --test: ${t.passed ? 'PASS' : 'FAIL'} (tests ${t.tests}, pass ${t.pass}, fail ${t.fail})`);
    console.log(`Open it: open "${dir}"`);
    return 0;
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error(e instanceof BuildAbort ? `eva create stopped: ${msg}` : `eva create failed: ${msg}`);
    return 1;
  }
}
