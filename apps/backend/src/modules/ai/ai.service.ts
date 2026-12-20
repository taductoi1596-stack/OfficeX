import { Injectable, Logger } from '@nestjs/common';
import { MobileService } from '../mobile/mobile.service';

@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(private readonly mobileService: MobileService) {}

  async summarize(userId: string, text: string): Promise<string> {
    this.logger.log(`Delegating AI summarization for user ${userId}`);
    const result = await this.mobileService.aiChatProxy(userId, {
      appId: 'ai',
      messages: [
        {
          role: 'system',
          content: 'You are a concise office assistant. Summarize the user text clearly in the same language without extra commentary.',
        },
        { role: 'user', content: text },
      ],
      temperature: 0.3,
    });
    return result.reply;
  }

  async translate(userId: string, text: string, targetLanguage: string): Promise<string> {
    this.logger.log(`Delegating AI translation to ${targetLanguage} for user ${userId}`);
    const result = await this.mobileService.aiChatProxy(userId, {
      appId: 'ai',
      messages: [
        {
          role: 'system',
          content: `You are a professional translator. Translate the user text accurately into ${targetLanguage}. Return only the translated text.`,
        },
        { role: 'user', content: text },
      ],
      temperature: 0.2,
    });
    return result.reply;
  }

  async suggest(userId: string, context: string): Promise<string[]> {
    this.logger.log(`Delegating AI suggestions for user ${userId}`);
    const result = await this.mobileService.aiChatProxy(userId, {
      appId: 'ai',
      messages: [
        {
          role: 'system',
          content: 'You are a helpful office writing assistant. Provide exactly 3 concise, actionable suggestions based on the context, one per line without preamble.',
        },
        { role: 'user', content: context },
      ],
      temperature: 0.6,
    });
    const lines = String(result.reply || '')
      .split(/\r?\n/)
      .map((line) => line.replace(/^\s*(?:\d+[.)]|[-*•])\s*/, '').trim())
      .filter(Boolean);
    return lines.length > 0 ? lines : [String(result.reply || '').trim()].filter(Boolean);
  }
}
