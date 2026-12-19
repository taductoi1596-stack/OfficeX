import { LLMProvider } from '../gateway/AIGateway';

export class LocalLLMProvider implements LLMProvider {
  public name = 'LocalLLM (Ollama)';
  private endpoint: string;
  private modelName: string;
  private accessToken?: string;

  constructor(options?: { endpoint?: string; modelName?: string; accessToken?: string }) {
    this.endpoint = options?.endpoint || 'http://127.0.0.1:11434/v1/chat/completions';
    this.modelName = options?.modelName || 'Gemma4:12b';
    this.accessToken = options?.accessToken;
  }

  public configure(options: { endpoint?: string; modelName?: string; accessToken?: string }) {
    if (options.endpoint) this.endpoint = options.endpoint;
    if (options.modelName) this.modelName = options.modelName;
    if (options.accessToken !== undefined) this.accessToken = options.accessToken;
  }

  public async generateText(prompt: string, context?: any): Promise<string> {
    const endpoint = context?.endpoint || this.endpoint;
    const model = context?.model || this.modelName;
    const token = context?.accessToken ?? this.accessToken;
    const headers: Record<string, string> = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;

    try {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model,
          messages: [
            { role: 'system', content: 'You are OfficeX AI, a highly capable assistant integrated into the OfficeX suite. You are helpful, concise, and smart.' },
            { role: 'user', content: prompt }
          ],
          temperature: typeof context?.temperature === 'number' ? context.temperature : 0.7,
          stream: false
        })
      });

      if (!response.ok) {
        throw new Error(`LLM Error: ${response.status} ${response.statusText}`);
      }

      const data = await response.json();
      const content =
        data?.choices?.[0]?.message?.content ??
        data?.choices?.[0]?.text ??
        data?.message?.content ??
        data?.response;
      if (typeof content !== 'string') {
        throw new Error('Phản hồi từ Local LLM không hợp lệ (thiếu nội dung).');
      }
      return content;
    } catch (error: any) {
      console.error('LLM Fetch Error:', error);
      throw new Error(`Không thể kết nối tới Local LLM: ${error.message}`);
    }
  }
}
