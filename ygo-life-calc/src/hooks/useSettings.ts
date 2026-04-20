import { useState, useCallback, useEffect, useMemo } from 'react';
import {
  GeminiDirectProvider,
  OpenAIProvider,
  ClaudeProvider,
  OllamaProvider,
  OpenRouterProvider,
} from '../utils/llmProvider';
import type { LLMProvider } from '../utils/llmProvider';

export type ProviderType = 'none' | 'gemini' | 'openai' | 'claude' | 'openrouter' | 'ollama';
export type ApiKeyStatus = 'unchecked' | 'checking' | 'ok' | 'error';

export interface Settings {
  providerType: ProviderType;
  geminiApiKey: string;
  geminiModel: string;
  openaiApiKey: string;
  openaiModel: string;
  claudeApiKey: string;
  claudeModel: string;
  openrouterApiKey: string;
  openrouterModel: string;
  ollamaEndpoint: string;
  ollamaModel: string;
}

const STORAGE_KEY = 'ygo-lp-settings';

export const DEFAULT_MODELS: Record<ProviderType, string> = {
  none: '',
  gemini: 'gemini-2.5-flash',
  openai: 'gpt-4o-mini',
  claude: 'claude-haiku-4-5-20251001',
  openrouter: 'google/gemini-2.0-flash-001',
  ollama: 'qwen2.5:7b',
};

const DEFAULT_SETTINGS: Settings = {
  providerType: 'none',
  geminiApiKey: '',
  geminiModel: DEFAULT_MODELS.gemini,
  openaiApiKey: '',
  openaiModel: DEFAULT_MODELS.openai,
  claudeApiKey: '',
  claudeModel: DEFAULT_MODELS.claude,
  openrouterApiKey: '',
  openrouterModel: DEFAULT_MODELS.openrouter,
  ollamaEndpoint: 'http://localhost:11434',
  ollamaModel: DEFAULT_MODELS.ollama,
};

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch { /* ignore */ }
  return { ...DEFAULT_SETTINGS };
}

/** Ollama は開発環境のみ表示 */
export const IS_DEV = import.meta.env.DEV as boolean;

export function useSettings() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [apiKeyStatus, setApiKeyStatus] = useState<ApiKeyStatus>('unchecked');

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  }, [settings]);

  const updateSettings = useCallback((patch: Partial<Settings>) => {
    setSettings(prev => ({ ...prev, ...patch }));
    // API キーやプロバイダーが変わったらステータスをリセット
    const keyFields: (keyof Settings)[] = [
      'providerType', 'geminiApiKey', 'openaiApiKey', 'claudeApiKey', 'openrouterApiKey',
      'ollamaEndpoint', 'ollamaModel',
    ];
    if (keyFields.some(k => k in patch)) {
      setApiKeyStatus('unchecked');
    }
  }, []);

  const clearApiKey = useCallback(() => {
    const keyFieldMap: Partial<Record<ProviderType, keyof Settings>> = {
      gemini: 'geminiApiKey',
      openai: 'openaiApiKey',
      claude: 'claudeApiKey',
      openrouter: 'openrouterApiKey',
    };
    const field = keyFieldMap[settings.providerType];
    if (field) {
      setSettings(prev => ({ ...prev, [field]: '' }));
      setApiKeyStatus('unchecked');
    }
  }, [settings.providerType]);

  const createProvider = useCallback((): LLMProvider | null => {
    switch (settings.providerType) {
      case 'none':
        return null;
      case 'gemini':
        return settings.geminiApiKey
          ? new GeminiDirectProvider(settings.geminiApiKey, settings.geminiModel)
          : null;
      case 'openai':
        return settings.openaiApiKey
          ? new OpenAIProvider(settings.openaiApiKey, settings.openaiModel)
          : null;
      case 'claude':
        return settings.claudeApiKey
          ? new ClaudeProvider(settings.claudeApiKey, settings.claudeModel)
          : null;
      case 'openrouter':
        return settings.openrouterApiKey
          ? new OpenRouterProvider(settings.openrouterApiKey, settings.openrouterModel)
          : null;
      case 'ollama':
        return new OllamaProvider(settings.ollamaEndpoint, settings.ollamaModel);
    }
  }, [settings]);

  const testConnection = useCallback(async () => {
    setApiKeyStatus('checking');
    try {
      const p = createProvider();
      if (!p) { setApiKeyStatus('error'); return; }
      await p.complete({
        systemPrompt: 'Output exactly: {}',
        history: [],
        contextMessage: '',
        transcript: 'test',
      });
      setApiKeyStatus('ok');
    } catch {
      setApiKeyStatus('error');
    }
  }, [createProvider]);

  // 起動時: 保存済みキーがあれば自動テスト
  useEffect(() => {
    const { providerType, geminiApiKey, openaiApiKey, claudeApiKey, openrouterApiKey } = settings;
    const hasKey =
      (providerType === 'gemini' && geminiApiKey) ||
      (providerType === 'openai' && openaiApiKey) ||
      (providerType === 'claude' && claudeApiKey) ||
      (providerType === 'openrouter' && openrouterApiKey) ||
      providerType === 'ollama';
    if (hasKey) void testConnection();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const canUseSpeech = useMemo(() => {
    if (settings.providerType === 'none') return false;
    if (settings.providerType === 'ollama') return true;
    return apiKeyStatus === 'ok';
  }, [settings.providerType, apiKeyStatus]);

  return { settings, updateSettings, apiKeyStatus, testConnection, createProvider, canUseSpeech, clearApiKey };
}
