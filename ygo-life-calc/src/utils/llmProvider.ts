export type ChatMessage = { role: 'user' | 'assistant'; content: string };

export interface LLMProvider {
  readonly name: string;
  complete(params: {
    systemPrompt: string;
    history: ChatMessage[];
    contextMessage: string;
    transcript: string;
  }): Promise<string>;
}

// ---------------------------------------------------------------------------
// Ollama
// ---------------------------------------------------------------------------

export class OllamaProvider implements LLMProvider {
  readonly name = 'ollama';
  readonly endpoint: string;
  readonly model: string;

  constructor(
    endpoint?: string,
    model?: string,
  ) {
    this.endpoint = endpoint ?? (import.meta.env.VITE_OLLAMA_ENDPOINT as string | undefined) ?? 'http://localhost:11434';
    this.model    = model    ?? (import.meta.env.VITE_OLLAMA_MODEL   as string | undefined) ?? 'qwen2.5:7b';
  }

  async complete({ systemPrompt, history, contextMessage, transcript }: {
    systemPrompt: string; history: ChatMessage[]; contextMessage: string; transcript: string;
  }): Promise<string> {
    const res = await fetch(`${this.endpoint}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: this.model,
        stream: false,
        format: 'json',
        messages: [
          { role: 'system', content: systemPrompt },
          ...history,
          { role: 'user', content: contextMessage },
          { role: 'user', content: transcript },
        ],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
    const data = await res.json() as { message?: { content?: string } };
    return data.message?.content ?? '';
  }
}

// ---------------------------------------------------------------------------
// Gemini Direct（APIキー直接指定）
// ---------------------------------------------------------------------------

export class GeminiDirectProvider implements LLMProvider {
  readonly name = 'gemini-direct';
  readonly apiKey: string;
  readonly model: string;

  constructor(apiKey: string, model?: string) {
    this.apiKey = apiKey;
    this.model = model ?? 'gemini-2.0-flash';
  }

  async complete({ systemPrompt, history, contextMessage, transcript }: {
    systemPrompt: string; history: ChatMessage[]; contextMessage: string; transcript: string;
  }): Promise<string> {
    const userText = contextMessage ? `${contextMessage}\n${transcript}` : transcript;

    const contents = [
      ...history.map((m) => ({
        role: m.role === 'assistant' ? 'model' : 'user',
        parts: [{ text: m.content }],
      })),
      { role: 'user', parts: [{ text: userText }] },
    ];

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${this.model}:generateContent?key=${this.apiKey}`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: { parts: [{ text: systemPrompt }] },
        contents,
        generationConfig: { responseMimeType: 'application/json' },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Gemini Direct HTTP ${res.status}`);
    const data = await res.json() as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    return data.candidates?.[0]?.content?.parts?.[0]?.text ?? '';
  }
}

// ---------------------------------------------------------------------------
// OpenAI（ChatGPT）
// ---------------------------------------------------------------------------

export class OpenAIProvider implements LLMProvider {
  readonly name = 'openai';
  readonly apiKey: string;
  readonly model: string;

  constructor(apiKey: string, model?: string) {
    this.apiKey = apiKey;
    this.model = model ?? 'gpt-4o-mini';
  }

  async complete({ systemPrompt, history, contextMessage, transcript }: {
    systemPrompt: string; history: ChatMessage[]; contextMessage: string; transcript: string;
  }): Promise<string> {
    const userText = contextMessage ? `${contextMessage}\n${transcript}` : transcript;

    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userText },
    ];

    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
    const data = await res.json() as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? '';
  }
}

// ---------------------------------------------------------------------------
// Anthropic Claude
// ---------------------------------------------------------------------------

export class ClaudeProvider implements LLMProvider {
  readonly name = 'claude';
  readonly apiKey: string;
  readonly model: string;

  constructor(apiKey: string, model?: string) {
    this.apiKey = apiKey;
    this.model = model ?? 'claude-haiku-4-5-20251001';
  }

  async complete({ systemPrompt, history, contextMessage, transcript }: {
    systemPrompt: string; history: ChatMessage[]; contextMessage: string; transcript: string;
  }): Promise<string> {
    const userText = contextMessage ? `${contextMessage}\n${transcript}` : transcript;

    const messages = [
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userText },
    ];

    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-allow-browser': 'true',
      },
      body: JSON.stringify({
        model: this.model,
        max_tokens: 1024,
        system: systemPrompt,
        messages,
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`Claude HTTP ${res.status}`);
    const data = await res.json() as {
      content?: Array<{ type?: string; text?: string }>;
    };
    return data.content?.find((b) => b.type === 'text')?.text ?? '';
  }
}

// ---------------------------------------------------------------------------
// OpenRouter（マルチモデルゲートウェイ）
// ---------------------------------------------------------------------------

export class OpenRouterProvider implements LLMProvider {
  readonly name = 'openrouter';
  readonly apiKey: string;
  readonly model: string;

  constructor(apiKey: string, model?: string) {
    this.apiKey = apiKey;
    this.model = model ?? 'google/gemini-2.0-flash-001';
  }

  async complete({ systemPrompt, history, contextMessage, transcript }: {
    systemPrompt: string; history: ChatMessage[]; contextMessage: string; transcript: string;
  }): Promise<string> {
    const userText = contextMessage ? `${contextMessage}\n${transcript}` : transcript;

    const messages = [
      { role: 'system', content: systemPrompt },
      ...history.map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: userText },
    ];

    const res = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${this.apiKey}`,
        'HTTP-Referer': typeof window !== 'undefined' ? window.location.origin : '',
        'X-Title': '遊戯王 LP カウンター',
      },
      body: JSON.stringify({
        model: this.model,
        messages,
        response_format: { type: 'json_object' },
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!res.ok) throw new Error(`OpenRouter HTTP ${res.status}`);
    const data = await res.json() as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    return data.choices?.[0]?.message?.content ?? '';
  }
}

