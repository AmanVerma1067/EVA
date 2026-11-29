/**
 * EVA "Ponytail" Pragmatic AI Coding Framework (Phase 19)
 * 7-Step YAGNI Decision Ladder & Anti-Over-Engineering Engine
 * 
 * Each rung is a real check: repo symbol search (2), stdlib table (3), native platform table (4),
 * target package.json (5), inline-helper table (6). locBudget is a guideline cap (a rule), not a measurement.
 * Enforces senior engineering pragmatism and prevents AI over-engineering:
 * 1. Necessity -> 2. Codebase Reuse -> 3. Standard Library -> 
 * 4. Native Platform -> 5. Installed Dependencies -> 6. Minimal Complexity -> 
 * 7. Minimal Implementation
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { EvaHomeManager } from '../distribution/EvaHomeManager.js';
import { DEP_ALTERNATIVES, DEP_CAPABILITIES, INLINE_RUNGS, NATIVE_RUNGS, SPECULATIVE_PATTERNS, STDLIB_RUNGS, type Rung } from './YagniTables.js';
import { isTestPath, listSourceFiles } from './RepoFiles.js';

export type PragmaticMode = 'lite' | 'full' | 'ultra' | 'off';

export type YagniStepName = 
  | 'NECESSITY'
  | 'CODEBASE_REUSE'
  | 'STANDARD_LIBRARY'
  | 'NATIVE_PLATFORM'
  | 'INSTALLED_DEPENDENCIES'
  | 'MINIMAL_COMPLEXITY'
  | 'MINIMAL_IMPLEMENTATION';

export type YagniDecision = 
  | 'REJECT'
  | 'REUSE'
  | 'STDLIB'
  | 'PLATFORM'
  | 'DEPENDENCY'
  | 'ONE_LINER'
  | 'MINIMAL_CODE';

export interface YagniEvaluationInput {
  taskDescription: string;
  targetLanguage?: string;
  proposedDependency?: string;
  workspaceRoot?: string;
  codeSnippet?: string;
  estimatedLinesOfCode?: number;
}

export interface ReuseMatch {
  name: string;
  file: string;
  line: number;
  /** How many task terms the symbol name shares. */
  sharedTerms: number;
}

export interface YagniEvaluationResult {
  decision: YagniDecision;
  step: number;
  stepName: YagniStepName;
  mode: PragmaticMode;
  approved: boolean;
  rationale: string;
  suggestedApproach: string;
  /** Guideline cap on lines of new code (a rule, not a measurement or a prediction). */
  locBudget: number;
  /** Existing repo symbols whose names share terms with the task (step 2 evidence). */
  matches?: ReuseMatch[];
  warnings: string[];
  remediation?: string;
}

export interface PragmaticConfig {
  mode: PragmaticMode;
  lastUpdated: string;
}

// ---- step 2 helpers: symbol search ----

const STOP = new Set(['add', 'new', 'custom', 'create', 'implement', 'build', 'make', 'write', 'writing', 'using', 'use', 'utility', 'utilities', 'util', 'utils', 'helper', 'helpers', 'function', 'method', 'class', 'module', 'code', 'support', 'feature', 'the', 'for', 'and', 'that', 'our', 'need', 'want', 'should', 'please', 'from', 'into', 'with', 'existing', 'simple', 'basic', 'get', 'set', 'run', 'handle', 'init', 'generate', 'default', 'main', 'index', 'options', 'data', 'value', 'item', 'items']);

const stem = (w: string): string => (w.length > 5 ? w.replace(/(?:ing|ers|er|ed|es|ion|ions|s)$/, '') : w.replace(/s$/, ''));

function termsOf(text: string): Set<string> {
  const words = text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().match(/[a-z][a-z0-9]{2,}/g) ?? [];
  return new Set(words.filter((w) => !STOP.has(w)).map(stem));
}

/** Words too common in code names to justify a reuse match on their own (e.g. "task" must not match `taskMd`). */
const GENERIC_TERMS = new Set(
  ['task', 'data', 'item', 'list', 'run', 'get', 'set', 'file', 'util', 'helper', 'manager', 'handler', 'process', 'value',
    'result', 'info', 'main', 'init', 'make', 'build', 'create', 'render', 'text', 'name', 'type', 'option', 'update', 'execute', 'execution'].map(stem),
);

const DECL_RES = [
  /^\s*(?:export\s+)?(?:default\s+)?(?:abstract\s+)?(?:async\s+)?(?:function\*?|class)\s+([A-Za-z_$][\w$]*)/,
  /^\s*(?:export\s+)?(?:const|let)\s+([A-Za-z_$][\w$]*)\s*(?::[^=]+)?=\s*(?:async\s*)?(?:<[^>]*>)?\s*(?:\([^)]*\)|[A-Za-z_$][\w$]*)\s*(?::\s*[^=]+)?=>/,
];

/** Finds repo functions/classes whose names share terms with the task. Strong = 2+ shared terms or a fully covered name. */
export function findReuseCandidates(task: string, root: string, limit = 5): ReuseMatch[] {
  const taskTerms = termsOf(task);
  if (taskTerms.size === 0) return [];
  const out: ReuseMatch[] = [];
  let files: string[] = [];
  try {
    files = listSourceFiles(root).filter((f) => !isTestPath(f)).slice(0, 4000);
  } catch {
    return [];
  }
  for (const rel of files) {
    let text: string;
    try {
      const abs = path.join(root, rel);
      if (fs.statSync(abs).size > 500_000) continue;
      text = fs.readFileSync(abs, 'utf-8');
    } catch {
      continue;
    }
    text.split('\n').forEach((line, i) => {
      for (const re of DECL_RES) {
        const m = re.exec(line);
        if (!m) continue;
        const name = m[1]!;
        const sym = termsOf(name);
        if (sym.size === 0) break;
        const shared = [...sym].filter((t) => taskTerms.has(t));
        const distinctive = shared.filter((t) => !GENERIC_TERMS.has(t));
        if (distinctive.length === 0) break;
        const covered = shared.length === sym.size;
        if (shared.length >= 2 || (covered && distinctive[0]!.length >= 4)) out.push({ name, file: rel, line: i + 1, sharedTerms: shared.length + (covered ? 0.5 : 0) });
        break;
      }
    });
  }
  return out.sort((a, b) => b.sharedTerms - a.sharedTerms || a.name.length - b.name.length || a.file.localeCompare(b.file)).slice(0, limit);
}

type RungResultSpec = { step: number; stepName: YagniStepName; decision: YagniDecision; budget: number; what: string };

/** The stdlib/native rung that covers the task's capability, with how to report it. */
interface Capability extends RungResultSpec {
  rung: Rung;
}

const BROWSER_MODULES = new Set(['HTML', 'CSS', 'DOM']);

function findCapability(probe: string): Capability | undefined {
  const std = STDLIB_RUNGS.find((r) => r.pattern.test(probe));
  if (std) return { rung: std, step: 3, stepName: 'STANDARD_LIBRARY', decision: 'STDLIB', budget: 30, what: 'Use the standard library' };
  const nat = NATIVE_RUNGS.find((r) => r.pattern.test(probe));
  if (!nat) return undefined;
  const what = BROWSER_MODULES.has(nat.module) ? 'Use the native browser feature' : 'Use the native platform tool';
  return { rung: nat, step: 4, stepName: 'NATIVE_PLATFORM', decision: 'PLATFORM', budget: 20, what };
}

/** A reuse match only preempts a capability rung when the symbol shares one of the capability's key terms (id words, e.g. date-picker -> date, picker). */
function coversCapability(m: ReuseMatch, cap: Capability | undefined): boolean {
  if (!cap) return true;
  const key = termsOf(cap.rung.id.replace(/-/g, ' '));
  return [...termsOf(m.name)].some((t) => key.has(t));
}

/** Per-evaluation state shared by the ladder steps. `warnings` is shared by reference with every result. */
interface EvalContext {
  task: string;
  root: string;
  probe: string;
  est: number | undefined;
  mode: PragmaticMode;
  warnings: string[];
  proposedDependency?: string;
}

export class YagniDecisionLadder {
  private mode: PragmaticMode = 'full';
  private homeManager?: EvaHomeManager;
  private configPath?: string;
  private persist: boolean;

  constructor(options?: {
    mode?: PragmaticMode;
    homeManager?: EvaHomeManager;
    persist?: boolean;
  }) {
    this.persist = options?.persist ?? true;
    if (options?.homeManager) {
      this.homeManager = options.homeManager;
      this.configPath = path.join(this.homeManager.getDirectoryPath('config'), 'pragmatic_settings.json');
    }
    if (options?.mode) {
      this.mode = options.mode;
    } else if (this.persist && this.configPath && fs.existsSync(this.configPath)) {
      try {
        const raw = fs.readFileSync(this.configPath, 'utf-8');
        const parsed = JSON.parse(raw) as PragmaticConfig;
        if (parsed.mode) {
          this.mode = parsed.mode;
        }
      } catch {
        this.mode = 'full';
      }
    }
  }

  /**
   * Retrieves current anti-over-engineering operational mode
   */
  public getMode(): PragmaticMode {
    return this.mode;
  }

  /**
   * Updates the anti-over-engineering mode and persists state if configured
   */
  public setMode(newMode: PragmaticMode): void {
    this.mode = newMode;
    if (this.persist && this.configPath) {
      try {
        const config: PragmaticConfig = {
          mode: this.mode,
          lastUpdated: new Date().toISOString(),
        };
        fs.mkdirSync(path.dirname(this.configPath), { recursive: true, mode: 0o700 });
        fs.writeFileSync(this.configPath, JSON.stringify(config, null, 2), { mode: 0o600 });
      } catch {
        // Silently tolerate persistence failure in test/ephemeral environments
      }
    }
  }

  /**
   * Evaluates a proposed coding task or feature against the 7-Step YAGNI Decision Ladder
   */
  public evaluate(input: YagniEvaluationInput): YagniEvaluationResult {
    const task = input.taskDescription.trim();
    const ctx: EvalContext = {
      task,
      root: input.workspaceRoot || process.cwd(),
      probe: [task, input.proposedDependency ?? '', input.codeSnippet ?? ''].join(' '),
      est: input.estimatedLinesOfCode,
      mode: this.mode,
      warnings: [],
      proposedDependency: input.proposedDependency,
    };
    if (this.mode === 'off') return this.offResult(ctx);
    const speculative = this.speculativeResult(ctx);
    if (speculative) return speculative;

    // Step 2: search the repo for existing symbols that share terms with the task, but let a recognised
    // stdlib/native capability win unless the symbol covers it (a reminder helper does not cover a date picker).
    const matches = findReuseCandidates(task, ctx.root);
    const cap = findCapability(ctx.probe);
    const strong = matches.find((m) => m.sharedTerms >= 2 && coversCapability(m, cap));
    if (strong) return this.reuseResult(ctx, strong, matches);
    if (cap) return this.capabilityResult(ctx, cap, matches);

    return this.dependencyOrFallback(ctx, matches);
  }

  /** Step 5 (dependencies), then a weak reuse match, then steps 6-7. */
  private dependencyOrFallback(ctx: EvalContext, matches: ReuseMatch[]): YagniEvaluationResult {
    const deps = this.readDeps(ctx.root);
    const dependency = this.proposedDependencyResult(ctx, deps) ?? this.installedResult(ctx, deps);
    if (dependency) return dependency;
    // Weak name match (a single fully covered term, e.g. 'logging' -> Logger) once tables and installed packages found nothing better
    if (matches.length) return this.reuseResult(ctx, matches[0]!, matches);
    return this.minimalResult(ctx);
  }

  private base(ctx: EvalContext): { mode: PragmaticMode; warnings: string[] } {
    return { mode: ctx.mode, warnings: ctx.warnings };
  }

  /** Mode OFF: no guardrails, permissive pass-through. */
  private offResult(ctx: EvalContext): YagniEvaluationResult {
    return {
      ...this.base(ctx),
      decision: 'MINIMAL_CODE',
      step: 7,
      stepName: 'MINIMAL_IMPLEMENTATION',
      approved: true,
      rationale: 'Anti-over-engineering guardrails are disabled (mode: off).',
      suggestedApproach: 'Direct implementation without YAGNI constraints.',
      locBudget: 500,
      warnings: ['Mode is OFF: Over-engineering checks are inactive.'],
    };
  }

  /** Step 1: Necessity (YAGNI). */
  private speculativeResult(ctx: EvalContext): YagniEvaluationResult | undefined {
    const spec = SPECULATIVE_PATTERNS.find((s) => s.pattern.test(ctx.task));
    if (!spec) return undefined;
    const est = ctx.est;
    return {
      ...this.base(ctx),
      decision: 'REJECT',
      step: 1,
      stepName: 'NECESSITY',
      approved: false,
      rationale: spec.rationale,
      suggestedApproach: 'Omit speculative implementation. Build only when concretely needed.',
      locBudget: 0,
      warnings: ['Task flagged as premature optimization or speculative architecture.'],
      remediation: 'Remove speculative abstraction and focus exclusively on the core requirement.',
    };
  }

  private reuseResult(ctx: EvalContext, m: ReuseMatch, matches: ReuseMatch[]): YagniEvaluationResult {
    const est = ctx.est;
    return {
      ...this.base(ctx),
      matches,
      decision: 'REUSE',
      step: 2,
      stepName: 'CODEBASE_REUSE',
      approved: true,
      rationale: `Existing code already looks relevant: ${matches.slice(0, 3).map((x) => `${x.name} (${x.file}:${x.line})`).join(', ')}.`,
      suggestedApproach: `Import and reuse '${m.name}' from ${m.file}:${m.line} instead of writing a new helper.`,
      locBudget: this.getLocBudget(15),
    };
  }

  private rungResult(ctx: EvalContext, r: Rung, spec: RungResultSpec): YagniEvaluationResult {
    return {
      ...this.base(ctx),
      decision: spec.decision,
      step: spec.step,
      stepName: spec.stepName,
      approved: true,
      rationale: r.rationale,
      suggestedApproach: `${spec.what} ${r.module === 'inline' ? r.api : `'${r.module}': ${r.api}`}.`,
      locBudget: this.getLocBudget(spec.budget),
    };
  }

  /** Steps 3 and 4: standard library, then native platform (browser HTML/CSS/DOM, OS CLIs, OS scheduler). */
  private capabilityResult(ctx: EvalContext, cap: Capability, matches: ReuseMatch[]): YagniEvaluationResult {
    const r = this.rungResult(ctx, cap.rung, cap);
    if (matches.length) r.matches = matches;
    return r;
  }

  private dependencyResult(ctx: EvalContext, rationale: string, approach: string): YagniEvaluationResult {
    return {
      ...this.base(ctx),
      decision: 'DEPENDENCY',
      step: 5,
      stepName: 'INSTALLED_DEPENDENCIES',
      approved: true,
      rationale,
      suggestedApproach: approach,
      locBudget: this.getLocBudget(40),
    };
  }

  /** Step 5a: a dependency the caller proposes. Installed -> approve; missing -> reject under full/ultra, warn under lite. */
  private proposedDependencyResult(ctx: EvalContext, deps: Record<string, string>): YagniEvaluationResult | undefined {
    const name = ctx.proposedDependency;
    if (!name) return undefined;
    if (name in deps) {
      return this.dependencyResult(ctx, `Package '${name}' is already installed in project dependencies.`, `Import from installed package '${name}'.`);
    }
    if (ctx.mode === 'full' || ctx.mode === 'ultra') {
      return {
        ...this.base(ctx),
        decision: 'REJECT',
        step: 5,
        stepName: 'INSTALLED_DEPENDENCIES',
        approved: false,
        rationale: `Installing new npm package '${name}' is blocked under ${ctx.mode.toUpperCase()} mode without explicit authorization.`,
        suggestedApproach: DEP_ALTERNATIVES[name.toLowerCase()] || 'Implement using Node.js standard library or existing workspace dependencies.',
        locBudget: 0,
        warnings: [`Unauthorized dependency introduction: '${name}'`],
        remediation: 'Replace with native Node.js standard library or existing package.',
      };
    }
    ctx.warnings.push(`Warning: Proposed dependency '${name}' is not currently in package.json.`);
    return undefined;
  }

  /** Step 5b: an installed package the task names or that covers a recognised capability. */
  private installedResult(ctx: EvalContext, deps: Record<string, string>): YagniEvaluationResult | undefined {
    const installed = this.matchInstalled(ctx.task, deps);
    if (!installed) return undefined;
    return this.dependencyResult(
      ctx,
      `package.json already has '${installed.pkg}' for ${installed.capability}.`,
      `Import from installed package '${installed.pkg}' instead of writing it yourself.`,
    );
  }

  /** Steps 6 and 7: inline helper / one-liner, else minimal code. */
  private minimalResult(ctx: EvalContext): YagniEvaluationResult {
    const { est } = ctx;
    const inline = INLINE_RUNGS.find((r) => r.pattern.test(ctx.probe));
    if (inline) return this.rungResult(ctx, inline, { step: 6, stepName: 'MINIMAL_COMPLEXITY', decision: 'ONE_LINER', budget: 10, what: 'Write it inline:' });
    if (this.isSimpleTransformation(ctx.task, est)) {
      return {
        ...this.base(ctx),
        decision: 'ONE_LINER',
        step: 6,
        stepName: 'MINIMAL_COMPLEXITY',
        approved: true,
        rationale: 'Task can be satisfied with a clean one-liner, regex, or concise pure function without classes.',
        suggestedApproach: 'Implement as an exported pure helper function (< 10 lines of code).',
        locBudget: this.getLocBudget(10),
      };
    }
    const budget = this.getLocBudget(est || 50);
    return {
      ...this.base(ctx),
      decision: 'MINIMAL_CODE',
      step: 7,
      stepName: 'MINIMAL_IMPLEMENTATION',
      approved: true,
      rationale: 'Steps 1-6 found nothing to reuse, no built-in, no native feature and no installed package. Implement minimal, strongly-typed code.',
      suggestedApproach: `Write focused TypeScript implementation adhering to max ${budget} LOC budget.`,
      locBudget: budget,
    };
  }

  private getLocBudget(baseBudget: number): number {
    switch (this.mode) {
      case 'ultra':
        return Math.max(10, Math.floor(baseBudget * 0.5));
      case 'full':
        return baseBudget;
      case 'lite':
        return Math.floor(baseBudget * 1.5);
      case 'off':
        return baseBudget * 3;
    }
  }

  private readDeps(root: string): Record<string, string> {
    try {
      const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf-8')) as Record<string, Record<string, string> | undefined>;
      return { ...pkg.dependencies, ...pkg.devDependencies };
    } catch {
      return {};
    }
  }

  /** An installed package the task names, or one that covers a recognised capability. */
  private matchInstalled(task: string, deps: Record<string, string>): { pkg: string; capability: string } | null {
    for (const name of Object.keys(deps)) {
      if (name.startsWith('@types/')) continue;
      const bare = name.replace(/^@[^/]+\//, '');
      if (new RegExp(`(?<![\\w-])${bare.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`, 'i').test(task)) return { pkg: name, capability: 'the package named in the task' };
    }
    for (const cap of DEP_CAPABILITIES) {
      const pkg = cap.packages.find((p) => p in deps);
      if (pkg && cap.pattern.test(task)) return { pkg, capability: cap.id };
    }
    return null;
  }

  private isSimpleTransformation(task: string, estimatedLoc?: number): boolean {
    if (estimatedLoc !== undefined && estimatedLoc <= 15) return true;
    return /\b(?:format\s*string|slugify|capitalize|trim|parse\s*number|filter\s*list|sort\s*by|is\s*empty|clamp)\b/i.test(task);
  }
}
