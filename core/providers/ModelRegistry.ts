/**
 * EVA AI Model Registry
 * Conforms to Section 11, 14, 15 of EVA Product Architecture, Distribution & Launch Spec
 * Maintains metadata for available AI models and agents across multiple providers.
 * Strictly separates metadata from credentials (API keys are never stored here).
 */

export type ModelCategory = 'fast' | 'reasoning' | 'coding' | 'vision' | 'local' | 'agent';

export type ProviderName = 'anthropic' | 'openai' | 'google' | 'ollama' | 'local';

export type AvailabilityStatus = 'AVAILABLE' | 'RATE_LIMITED' | 'UNAVAILABLE' | 'UNKNOWN';

export interface ModelMetadata {
  id: string;
  name: string;
  provider: ProviderName;
  category: ModelCategory;
  contextWindowTokens: number;
  capabilities: Array<'chat' | 'streaming' | 'tool_calling' | 'vision' | 'embeddings'>;
  costClass: 'free' | 'low' | 'medium' | 'high';
  latencyClass: 'low' | 'medium' | 'high';
  privacyClass: 'local' | 'enterprise' | 'cloud';
  availability: AvailabilityStatus;
  rateLimitResetTime?: number;
  notes?: string;
}

export class ModelRegistry {
  private models: Map<string, ModelMetadata> = new Map();

  constructor() {
    this.registerDefaults();
  }

  private registerDefaults(): void {
    // 1. Coding Agent (Claude Code CLI)
    this.register({
      id: 'claude-code-cli',
      name: 'Claude Code Agent',
      provider: 'anthropic',
      category: 'agent', // harness entry (availability probe); the models it runs are routed by ModelRouting
      contextWindowTokens: 200000,
      capabilities: ['chat', 'streaming', 'tool_calling'],
      costClass: 'medium',
      latencyClass: 'medium',
      privacyClass: 'cloud',
      availability: 'UNKNOWN',
      notes: 'Local Claude Code CLI (`claude -p`); integrated development agent for codebase reviews and task implementation',
    });

    // 2. Fast Model (Claude Haiku 5.5)
    this.register({
      id: 'claude-haiku-5-5',
      name: 'Claude Haiku 5.5',
      provider: 'anthropic',
      category: 'fast',
      contextWindowTokens: 200000,
      capabilities: ['chat', 'streaming', 'tool_calling'],
      costClass: 'low',
      latencyClass: 'low',
      privacyClass: 'cloud',
      availability: 'UNKNOWN',
      notes: 'Low-latency dialogue and rapid intent parsing',
    });

    // 3. Coding (Sonnet 5.5) and reasoning/agent (Opus 5.5) models, matching core/providers/ModelRouting.ts tiers, reached through the Claude Code CLI (--model)
    this.register({
      id: 'claude-sonnet-5-5',
      name: 'Claude Sonnet 5.5',
      provider: 'anthropic',
      category: 'coding',
      contextWindowTokens: 200000,
      capabilities: ['chat', 'streaming', 'tool_calling', 'vision'],
      costClass: 'medium',
      latencyClass: 'medium',
      privacyClass: 'cloud',
      availability: 'UNKNOWN',
      notes: 'Everyday coding and medium tasks (EVA medium tier)',
    });

    this.register({
      id: 'claude-opus-5-5',
      name: 'Claude Opus 5.5',
      provider: 'anthropic',
      category: 'reasoning',
      contextWindowTokens: 200000,
      capabilities: ['chat', 'streaming', 'tool_calling', 'vision'],
      costClass: 'high',
      latencyClass: 'high',
      privacyClass: 'cloud',
      availability: 'UNKNOWN',
      notes: 'Deepest reasoning; used only via the Claude Code CLI',
    });

    // 4. Local Model (Ollama / Llama 3)
    this.register({
      id: 'ollama-llama-3',
      name: 'Ollama Llama 3 (Local)',
      provider: 'ollama',
      category: 'local',
      contextWindowTokens: 8192,
      capabilities: ['chat', 'streaming'],
      costClass: 'free',
      latencyClass: 'low',
      privacyClass: 'local',
      availability: 'UNKNOWN',
      notes: 'Offline-capable private local inference running entirely on host Mac',
    });

    // 5. Vision Model (macOS Vision Subsystem)
    this.register({
      id: 'macos-native-vision',
      name: 'macOS Native Vision & OCR',
      provider: 'local',
      category: 'vision',
      contextWindowTokens: 4096,
      capabilities: ['vision'],
      costClass: 'free',
      latencyClass: 'low',
      privacyClass: 'local',
      availability: 'UNKNOWN',
      notes: 'On-device Apple Vision Framework OCR and window screen inspection',
    });
  }

  public register(model: ModelMetadata): void {
    this.models.set(model.id, model);
  }

  public get(id: string): ModelMetadata | undefined {
    return this.models.get(id);
  }

  public getAll(): ModelMetadata[] {
    return Array.from(this.models.values());
  }

  public getByCategory(category: ModelCategory): ModelMetadata[] {
    return this.getAll().filter((m) => m.category === category);
  }

  public updateAvailability(
    id: string,
    status: AvailabilityStatus,
    resetTime?: number
  ): void {
    const model = this.models.get(id);
    if (model) {
      model.availability = status;
      model.rateLimitResetTime = resetTime;
    }
  }
}

