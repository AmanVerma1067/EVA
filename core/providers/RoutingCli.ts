import { routeTask, type Role } from './ModelRouting.js';

/** `eva route "<task>" [--role orchestrator|worker] [--files N] [--json]` */
export function runRouteCli(args: string[]): number {
  const flag = (n: string) => args.indexOf(`--${n}`);
  const val = (n: string) => (flag(n) >= 0 ? args[flag(n) + 1] : undefined);
  const consumed = new Set(['--role', '--files', '--model'].flatMap((f) => (args.includes(f) ? [args.indexOf(f), args.indexOf(f) + 1] : [])));
  const task = args.filter((a, i) => !a.startsWith('--') && !consumed.has(i)).join(' ').trim();
  const role = (val('role') ?? 'worker') as Role;
  if (!task || (role !== 'orchestrator' && role !== 'worker')) {
    console.error('Usage: eva route "<task>" [--role orchestrator|worker] [--files N] [--model ID] [--json]');
    return 2;
  }
  const files = val('files');
  const r = routeTask(task, { role, override: val('model'), signals: files ? { filesInScope: Number(files) } : undefined });
  if (flag('json') >= 0) console.log(JSON.stringify({ task, role, ...r }, null, 2));
  else {
    console.log(`task:      ${task}\nrole:      ${role}\ntier:      ${r.tier}\nmodel:     ${r.model}${r.overridden ? ' (user override)' : ''}`);
    console.log(`fallbacks: ${r.fallbacks.join(' > ') || '-'}\nreasons:\n${r.reasons.map((x) => `  - ${x}`).join('\n')}`);
  }
  return 0;
}
