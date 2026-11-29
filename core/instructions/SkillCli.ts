/**
 * `eva skill [list | <name> ...args]`: runs a skill declared in an instruction file (kind: skill).
 * The file's `command:` names the built-in routine; the file itself documents what the routine reports.
 */
import { loadInstructions } from './InstructionLibrary.js';
import { runStatusReportCli } from '../reports/StatusReport.js';

const ROUTINES: Record<string, (args: string[]) => Promise<number> | number> = {
  'status-report': (args) => runStatusReportCli(args),
};

export async function runSkillCli(args: string[], repoRoot: string = process.cwd()): Promise<number> {
  const [name, ...rest] = args;
  const skills = loadInstructions({ repoRoot }).instructions.filter((i) => i.kind === 'skill');
  if (!name || name === 'list') {
    for (const s of skills) console.log(`${s.name.padEnd(20)} ${String(s.command ?? '-').padEnd(16)} ${s.summary}`);
    console.log(`${skills.length} skill(s). Run: eva skill <name> [args]`);
    return 0;
  }
  const skill = skills.find((s) => s.name === name || s.command === name);
  if (!skill) {
    console.error(`Unknown skill "${name}". Available: ${skills.map((s) => s.name).join(', ') || 'none'}`);
    return 2;
  }
  const routine = skill.command ? ROUTINES[skill.command] : undefined;
  if (!routine) {
    console.error(`Skill "${skill.name}" names command "${skill.command ?? ''}", which has no built-in routine.`);
    return 2;
  }
  return routine(rest);
}
