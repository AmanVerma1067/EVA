/** Types and constants for `eva structure` (repo restructuring map). Every number in a StructureMap is an exact count. */

export const OVERSIZED_FILE_LINES = 400;
export const OVERSIZED_SYMBOL_LINES = 150;
export const HUB_FAN_IN = 10;
export const TOP_SYMBOLS = 5;
export const TOP_HUBS = 10;

export interface FileNode {
  path: string;
  lines: number;
  topLevelSymbols: number;
  fanIn: number;
  fanOut: number;
  externalImports: number;
  unresolvedImports: number;
}

export interface Edge { from: string; to: string }

export interface Cycle {
  files: string[];
  /** One concrete cycle, first file repeated at the end. */
  path: string[];
  selfImport: boolean;
  /** Rule (c): cycle edge whose target has the lowest fan-in. */
  cut: { from: string; to: string; targetFanIn: number; breaksAllCycles: boolean };
}

export interface Orphan { path: string; lines: number; testOnly: boolean; testImporters: string[] }

export interface SymbolSize { name: string; kind: string; startLine: number; endLine: number; lines: number }

export interface Section { title: string; startLine: number; endLine: number }

export interface SplitSuggestion {
  rule: 'sections' | 'symbol-groups' | 'split-function' | 'cut-cycle-edge' | 'hub';
  file: string;
  text: string;
}

export interface Oversized {
  path: string;
  lines: number;
  topSymbols: SymbolSize[];
  bigSymbols: SymbolSize[];
  suggestions: SplitSuggestion[];
}

export interface LayerViolation { file: string; line: number; importPath: string; to: string; fromLayer: string; toLayer: string }

export interface ModuleEdge { from: string; to: string; count: number }

export interface StructureMap {
  repoRoot: string;
  summary: {
    files: number; edges: number; cycles: number; orphans: number; orphanLines: number; testOnlyOrphans: number;
    oversizedFiles: number; bigSymbols: number; layeringViolations: number; hubs: number; externalImports: number; unresolvedImports: number;
  };
  nodes: FileNode[];
  edges: Edge[];
  modules: string[];
  moduleEdges: ModuleEdge[];
  cycles: Cycle[];
  orphans: Orphan[];
  oversized: Oversized[];
  hubs: { path: string; fanIn: number; text: string }[];
  violations: LayerViolation[];
  cutSuggestions: SplitSuggestion[];
}

export type StructureFormat = 'terminal' | 'markdown' | 'json' | 'mermaid';
