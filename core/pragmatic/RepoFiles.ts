/**
 * Small repo-file helpers shared by the pragmatic analyzers (local only: git + fs).
 */

import { execFileSync } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';

const SKIP_DIRS = new Set(['node_modules', 'dist', '.git', 'coverage', 'build', '.eva_refactor_backup']);

export const isTestPath = (rel: string): boolean =>
  /(^|\/)(tests?|__tests__)\//.test(rel) || /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(rel);

function git(root: string, args: string[]): string | null {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf-8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'ignore'] });
  } catch {
    return null;
  }
}

function walk(dir: string, root: string, out: string[]): void {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const abs = path.join(dir, e.name);
    if (e.isDirectory()) walk(abs, root, out);
    else out.push(path.relative(root, abs));
  }
}

/** Repo-relative files matching `exts` (tracked + untracked-not-ignored via git, else a directory walk). */
export function listFiles(root: string, exts: string[]): string[] {
  const raw = git(root, ['ls-files', '--cached', '--others', '--exclude-standard']);
  let files: string[];
  if (raw === null) {
    files = [];
    walk(root, root, files);
  } else {
    files = raw.split('\n').filter(Boolean);
  }
  return files
    .filter((f) => exts.some((e) => f.endsWith(e)) && !f.endsWith('.d.ts') && fs.existsSync(path.join(root, f)))
    .sort();
}

export const listSourceFiles = (root: string): string[] => listFiles(root, ['.ts', '.tsx', '.js', '.jsx', '.mts']);

/** Files changed vs HEAD plus untracked files (repo-relative, existing only); [] outside git or when clean. */
export function changedFiles(root: string): string[] {
  const diff = git(root, ['diff', '--name-only', 'HEAD']);
  const untracked = git(root, ['ls-files', '--others', '--exclude-standard']);
  const all = [...(diff ?? '').split('\n'), ...(untracked ?? '').split('\n')].filter(Boolean);
  return [...new Set(all)].filter((f) => fs.existsSync(path.join(root, f)) && !SKIP_DIRS.has(f.split('/')[0]!));
}
