import { z } from 'zod';
import * as path from 'node:path';
import { EvaHomeManager } from '../distribution/EvaHomeManager.js';

const DEFAULT_EVA_HOME = new EvaHomeManager().getBasePath();

const DEFAULT_SERVER = {
  host: '127.0.0.1',
  port: 8765,
  tlsEnabled: false,
};

const DEFAULT_SECURITY = {
  sessionTtlMs: 12 * 60 * 60 * 1000, // 12 hours
  pairingPinTtlMs: 5 * 60 * 1000, // 5 minutes
  maxApprovalWaitMs: 30 * 1000, // 30 seconds
  nonceWindowMs: 30 * 1000, // 30 seconds
};

const DEFAULT_AGENT = {
  maxTaskDurationMs: 10 * 60 * 1000, // 10 minutes
  maxToolCallsPerTask: 50,
  maxConsecutiveRetries: 3,
  toolTimeoutDefaultMs: 30 * 1000, // 30 seconds
};

const DEFAULT_STORAGE = {
  dataDir: DEFAULT_EVA_HOME,
  auditLogPath: path.join(DEFAULT_EVA_HOME, 'audit', 'audit.log'),
  databasePath: path.join(DEFAULT_EVA_HOME, 'state', 'eva.sqlite'),
  trustedDevicesPath: path.join(DEFAULT_EVA_HOME, 'config', 'trusted_devices.json'),
};

const DEFAULT_WORKSPACE = {
  allowedRoots: [process.cwd()],
};

export const ConfigSchema = z.object({
  environment: z.enum(['development', 'test', 'production']).default('development'),
  server: z.object({
    host: z.string().default(DEFAULT_SERVER.host),
    port: z.number().int().min(1024).max(65535).default(DEFAULT_SERVER.port),
    tlsEnabled: z.boolean().default(DEFAULT_SERVER.tlsEnabled),
  }).default(DEFAULT_SERVER),
  security: z.object({
    sessionTtlMs: z.number().int().positive().default(DEFAULT_SECURITY.sessionTtlMs),
    pairingPinTtlMs: z.number().int().positive().default(DEFAULT_SECURITY.pairingPinTtlMs),
    maxApprovalWaitMs: z.number().int().positive().default(DEFAULT_SECURITY.maxApprovalWaitMs),
    nonceWindowMs: z.number().int().positive().default(DEFAULT_SECURITY.nonceWindowMs),
  }).default(DEFAULT_SECURITY),
  agent: z.object({
    maxTaskDurationMs: z.number().int().positive().default(DEFAULT_AGENT.maxTaskDurationMs),
    maxToolCallsPerTask: z.number().int().positive().default(DEFAULT_AGENT.maxToolCallsPerTask),
    maxConsecutiveRetries: z.number().int().positive().default(DEFAULT_AGENT.maxConsecutiveRetries),
    toolTimeoutDefaultMs: z.number().int().positive().default(DEFAULT_AGENT.toolTimeoutDefaultMs),
  }).default(DEFAULT_AGENT),
  storage: z.object({
    dataDir: z.string().default(DEFAULT_STORAGE.dataDir),
    auditLogPath: z.string().default(DEFAULT_STORAGE.auditLogPath),
    databasePath: z.string().default(DEFAULT_STORAGE.databasePath),
    trustedDevicesPath: z.string().default(DEFAULT_STORAGE.trustedDevicesPath),
  }).default(DEFAULT_STORAGE),
  workspace: z.object({
    allowedRoots: z.array(z.string()).default(DEFAULT_WORKSPACE.allowedRoots),
  }).default(DEFAULT_WORKSPACE),
});

export type EvaConfig = z.infer<typeof ConfigSchema>;

let currentConfig: EvaConfig | null = null;

export function loadConfig(overrides?: Partial<EvaConfig>): EvaConfig {
  const evaHome = new EvaHomeManager().getBasePath();
  const parsed = ConfigSchema.parse({
    environment: process.env.NODE_ENV ?? 'development',
    server: {
      host: process.env.EVA_HOST ?? '127.0.0.1',
      port: process.env.EVA_PORT ? parseInt(process.env.EVA_PORT, 10) : 8765,
    },
    storage: {
      dataDir: process.env.EVA_DATA_DIR ?? evaHome,
      auditLogPath: process.env.EVA_AUDIT_LOG ?? path.join(evaHome, 'audit', 'audit.log'),
      databasePath: process.env.EVA_DB ?? path.join(evaHome, 'state', 'eva.sqlite'),
      trustedDevicesPath: process.env.EVA_DEVICES ?? path.join(evaHome, 'config', 'trusted_devices.json'),
    },
    ...overrides,
  });

  currentConfig = parsed;
  return parsed;
}

export function getConfig(): EvaConfig {
  if (!currentConfig) {
    return loadConfig();
  }
  return currentConfig;
}
