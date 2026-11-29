/**
 * Minimal frontmatter parser for EVA instruction files: `key: value` scalars and inline `[a, b c]` lists between
 * two `---` lines. No YAML library. Validation is done with zod.
 */

import { z } from 'zod';

export type FrontmatterValue = string | string[];

const unquote = (s: string): string => (/^(["']).*\1$/.test(s) && s.length >= 2 ? s.slice(1, -1) : s);

function parseValue(raw: string, lineNo: number): FrontmatterValue {
  const v = raw.trim();
  if (!v.startsWith('[')) return unquote(v);
  if (!v.endsWith(']')) throw new Error(`frontmatter line ${lineNo}: unterminated list`);
  return v
    .slice(1, -1)
    .split(',')
    .map((x) => unquote(x.trim()))
    .filter((x) => x.length > 0);
}

/** Splits a file into frontmatter data and body. Throws Error with a readable reason on malformed input. */
export function parseFrontmatter(raw: string): { data: Record<string, FrontmatterValue>; body: string } {
  const lines = raw.replace(/^﻿/, '').replace(/\r\n/g, '\n').split('\n');
  if (lines[0]?.trim() !== '---') throw new Error('missing frontmatter (file must start with ---)');
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === '---');
  if (end < 0) throw new Error('unterminated frontmatter (no closing ---)');
  const data: Record<string, FrontmatterValue> = {};
  for (let i = 1; i < end; i++) {
    const line = lines[i] ?? '';
    if (line.trim() === '') continue;
    const m = /^([A-Za-z][\w-]*):(.*)$/.exec(line);
    if (!m) throw new Error(`frontmatter line ${i + 1}: expected "key: value"`);
    const key = m[1] as string;
    if (key in data) throw new Error(`frontmatter line ${i + 1}: duplicate key "${key}"`);
    data[key] = parseValue(m[2] as string, i + 1);
  }
  return { data, body: lines.slice(end + 1).join('\n') };
}

export const FrontmatterSchema = z.object({
  name: z.string().regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'name must be kebab-case'),
  title: z.string().min(1),
  kind: z.enum(['guideline', 'skill']),
  applies: z.enum(['always', 'keywords']),
  keywords: z.array(z.string().min(1)).default([]),
  priority: z.coerce.number().int().min(1).max(100),
  summary: z.string().min(1),
  command: z.string().min(1).optional(),
  /** `repo`: only relevant when the working directory already has source files. */
  requires: z.enum(['repo']).optional(),
  /** Project sizes this instruction applies to; omitted = every size. */
  sizes: z.array(z.enum(['tiny', 'project'])).optional(),
});

export type FrontmatterFields = z.infer<typeof FrontmatterSchema>;

/** Validates parsed data; throws Error listing every problem. */
export function validateFrontmatter(data: Record<string, FrontmatterValue>): FrontmatterFields {
  const r = FrontmatterSchema.safeParse(data);
  if (r.success) return r.data;
  throw new Error(r.error.issues.map((i) => `${i.path.join('.') || 'frontmatter'}: ${i.message}`).join('; '));
}
