/**
 * EVA Context Pruner & Semantic Compactor
 * Conforms to Section 4 of EVA Master Architecture Spec (Phase 18)
 * Strips context bloat, produces diff-only slices, and reports exact character/line sizes.
 */

import * as fs from 'node:fs';
import * as path from 'node:path';
import { ASTSymbolParser, ContextSliceResult, sliceSizes } from './ASTSymbolParser.js';

export interface PruneOptions {
  stripComments?: boolean;
  stripBlankLines?: boolean;
  stripLicenses?: boolean;
  targetSymbol?: string;
}

export interface DiffSliceResult {
  modifiedFiles: string[];
  totalDiffLines: number;
  diffContext: string;
  /** Exact sizes of the diff pack. Savings fields exist only when the original files' contents were supplied. */
  diffChars: number;
  diffLines: number;
  originalChars?: number;
  originalLines?: number;
  charReductionPct?: number;
}

export class ContextPruner {
  private parser: ASTSymbolParser;

  constructor(parser?: ASTSymbolParser) {
    this.parser = parser ?? new ASTSymbolParser();
  }

  /**
   * Compacts raw code by removing license headers, redundant comments, and trailing whitespaces
   */
  public compactCode(code: string, options?: PruneOptions): string {
    const stripLicenses = options?.stripLicenses ?? true;
    const stripComments = options?.stripComments ?? false;
    const stripBlankLines = options?.stripBlankLines ?? true;

    let result = code;

    // 1. Strip top-level license / copyright headers (e.g. /* Copyright ... */)
    if (stripLicenses) {
      result = result.replace(/^\/\*[\s\S]*?(?:copyright|license|mit|apache)[\s\S]*?\*\//i, '');
    }

    // 2. Strip single line and multi-line comments if requested
    if (stripComments) {
      // Preserve directive comments (like // @ts-ignore)
      result = result.replace(/\/\*(?![\s\S]*?@ts-)[\s\S]*?\*\//g, '');
      result = result.replace(/^(?!\s*\/\/\s*@ts-)\s*\/\/.*$/gm, '');
    }

    // 3. Compact whitespace and empty lines
    if (stripBlankLines) {
      result = result.replace(/[ \t]+$/gm, ''); // Trailing spaces
      result = result.replace(/\n{3,}/g, '\n\n'); // Multiple blank lines -> single blank line
    }

    return result.trim();
  }

  /**
   * Generates a context slice for a file on disk
   */
  public pruneFile(filePath: string, targetSymbol?: string): ContextSliceResult {
    if (!fs.existsSync(filePath)) {
      throw new Error(`File not found: ${filePath}`);
    }
    const code = fs.readFileSync(filePath, 'utf-8');
    return this.parser.createContextSlice({
      code,
      fileName: path.basename(filePath),
      targetSymbol,
    });
  }

  /**
   * Creates a diff-only context slice from a git diff output
   * Only feeds immediate change contexts to models, avoiding full file re-reads
   */
  public createDiffSlice(rawDiff: string, originalFilesText?: string): DiffSliceResult {
    const lines = rawDiff.split('\n');
    const modifiedFiles = new Set<string>();
    const highSignalLines: string[] = [];

    let currentFile = '';
    for (const line of lines) {
      if (line.startsWith('diff --git ')) {
        const parts = line.split(' ');
        currentFile = parts[parts.length - 1]?.replace(/^[ab]\//, '') || 'unknown';
        modifiedFiles.add(currentFile);
        highSignalLines.push(`\n=== MODIFIED: ${currentFile} ===`);
      } else if (line.startsWith('@@ ')) {
        highSignalLines.push(line);
      } else if (line.startsWith('+') || line.startsWith('-')) {
        highSignalLines.push(line);
      } else if (line.startsWith(' ')) {
        // Context lines: preserve only concise context
        highSignalLines.push(line);
      }
    }

    const diffContext = highSignalLines.join('\n').trim();
    const base = {
      modifiedFiles: Array.from(modifiedFiles),
      totalDiffLines: highSignalLines.length,
      diffContext,
      diffChars: diffContext.length,
      diffLines: diffContext === '' ? 0 : diffContext.split('\n').length,
    };
    if (originalFilesText === undefined) return base;
    const { originalChars, originalLines, charReductionPct } = sliceSizes(originalFilesText, diffContext);
    return { ...base, originalChars, originalLines, charReductionPct };
  }
}
