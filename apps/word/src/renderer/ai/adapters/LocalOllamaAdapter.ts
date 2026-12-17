import { IAIProviderAdapter, AIProviderStatus, AIModelInfo } from '../IAIProviderAdapter';

export class LocalOllamaAdapter implements IAIProviderAdapter {
  id = 'ollama';
  name = 'Local / Remote Ollama';
  status: AIProviderStatus = 'offline';
  private installedModels: string[] = [];
  private configuredModel = 'Qwen3:8b';
  public modelReady = false;
  private configUnsub?: () => void;

  async initialize(): Promise<void> {
    const aiApi = (window as any).electronAPI?.ai;
    if (aiApi?.getConfig) {
      const syncCfg = async () => {
        try {
          const cfg = await aiApi.getConfig();
          if (cfg?.models?.word) this.configuredModel = cfg.models.word;
          if (Array.isArray(cfg?.availableModels)) {
            this.installedModels = cfg.availableModels;
          }
          this.status = cfg?.publicOllamaUrl || cfg?.fallbackOllamaUrl ? 'online' : 'offline';
          this.modelReady = true;
        } catch {
          this.status = 'offline';
        }
      };
      await syncCfg();
      if (!this.configUnsub && typeof aiApi.onConfigChanged === 'function') {
        this.configUnsub = aiApi.onConfigChanged(() => { void syncCfg(); });
      }
      return;
    }

    try {
      const res = await fetch('http://127.0.0.1:11434/api/tags').catch(() => null);
      if (res && res.ok) {
        this.status = 'online';
        const data = await res.json();
        this.installedModels = data.models?.map((m: any) => m.name) || [];
        this.modelReady = this.installedModels.some(m => m.toLowerCase().includes('qwen3:8b'));
      } else {
        this.status = 'offline';
      }
    } catch {
      this.status = 'offline';
    }
  }

  async healthCheck(): Promise<boolean> {
    return this.status === 'online';
  }

  isModelInstalled(model: string): boolean {
    return this.installedModels.includes(model) || this.installedModels.some(m => m.startsWith(model));
  }

  getModels(): AIModelInfo[] {
    const names = Array.from(new Set([this.configuredModel, ...this.installedModels].filter(Boolean)));
    if (names.length === 0) {
      return [
        { id: 'Qwen3:8b', name: 'Qwen 3 (8B) - Default', maxTokens: 8192, visionSupport: false, costPer1kPrompt: 0, costPer1kCompletion: 0 }
      ];
    }
    return names.map((id, idx) => ({
      id,
      name: idx === 0 ? `${id} (Admin)` : id,
      maxTokens: 8192,
      visionSupport: false,
      costPer1kPrompt: 0,
      costPer1kCompletion: 0,
    }));
  }

  streamChat(
    modelId: string,
    prompt: string,
    systemPrompt: string,
    options: Record<string, any>,
    onToken: (token: string) => void,
    onComplete: (fullText: string) => void,
    onError: (error: Error) => void
  ): () => void {
    const controller = new AbortController();
    let fullText = '';

    const isChat = options.operation === 'chat';

    const messages = isChat
      ? [
          { role: 'system', content: systemPrompt || 'You are OfficeX Copilot, a helpful local AI assistant powered by Qwen3. Answer concisely.' },
          { role: 'user', content: prompt }
        ]
      : [
          { role: 'user', content: `${systemPrompt}\n\nTask context/text:\n${prompt}\n\nProvide ONLY the result, without markdown blocks or explanations.` }
        ];

    const aiApi = (window as any).electronAPI?.ai;
    const targetModel = modelId && modelId !== 'qwen2.5:1.5b' ? modelId : this.configuredModel;

    if (aiApi?.streamStart && typeof aiApi?.onStreamData === 'function') {
      let cancelled = false;
      const requestId = `word_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const unsub = aiApi.onStreamData((data: any) => {
        if (!data || data.requestId !== requestId || cancelled) return;
        if (data.token) {
          fullText += data.token;
          onToken(data.token);
        }
        if (data.done) {
          unsub();
          if (data.error) {
            onError(new Error(String(data.error)));
          } else {
            onComplete(data.fullText || fullText);
          }
        }
      });

      aiApi.streamStart({
        requestId,
        appId: 'word',
        model: targetModel,
        messages,
        temperature: options.temperature ?? (isChat ? 0.7 : 0.2),
        maxTokens: options.maxTokens ?? 4096,
      }).catch((err: any) => {
        if (!cancelled) {
          unsub();
          onError(err instanceof Error ? err : new Error(String(err)));
        }
      });

      return () => {
        cancelled = true;
        unsub();
        void aiApi.streamCancel?.(requestId);
      };
    }

    const payload = {
      model: targetModel || 'Qwen3:8b',
      messages,
      stream: true,
      options: {
        temperature: options.temperature ?? (isChat ? 0.7 : 0.2),
        top_k: isChat ? 40 : 10,
        top_p: options.topP ?? (isChat ? 0.9 : 0.5),
        num_ctx: options.maxTokens ?? 4096
      }
    };

    fetch('http://127.0.0.1:11434/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: controller.signal
    }).then(async (response) => {
      if (!response.body) throw new Error('No response body');
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n').filter(l => l.trim() !== '');
        
        for (const line of lines) {
          try {
            const data = JSON.parse(line);
            if (data.message && data.message.content) {
              fullText += data.message.content;
              onToken(data.message.content);
            }
          } catch (e) {
            // ignore JSON parse errors for incomplete chunks
          }
        }
      }
      onComplete(fullText);
    }).catch(err => {
      if (err.name === 'AbortError') return;
      onError(err);
    });

    return () => { controller.abort(); };
  }
}
