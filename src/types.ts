export type LlmProvider = "lmstudio" | "openrouter";

export interface PublicConfig {
  provider: LlmProvider;
  lmStudioBaseUrl: string;
  lmStudioModel: string;
  openRouterModel: string;
  vaultDir: string;
  openRouterBaseUrl: string;
  openRouterKeyConfigured: boolean;
  lmStudioKeyConfigured: boolean;
  apiTokenConfigured: boolean;
}

export interface LlmModelInfo {
  id: string;
  ownedBy?: string;
  contextLength?: number;
}

export interface SessionState {
  active: boolean;
  topic: string;
  folder: string | null;
  start_time: string | null;
}

export interface VaultFolderSummary {
  folder: string;
  noteCount: number;
  hasIndex: boolean;
  updatedAt: string;
}

export interface VaultNoteSummary {
  folder: string;
  filename: string;
  title: string;
  url: string;
  type: string;
  date: string;
  aiProcessed: boolean;
  aiProvider?: string;
  aiModel?: string;
}

export interface CaptureResult {
  folder: string;
  filename: string;
  title: string;
  aiProcessed: boolean;
  provider: string;
  model: string;
  fallbackReason?: string;
  content: string;
}
