import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiSummarizeDto, AiTranslateDto, AiSuggestDto } from './dto/ai-request.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LicenseGuard } from '../auth/guards/license.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@Controller('ai')
@UseGuards(JwtAuthGuard, LicenseGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('summarize')
  async summarize(@CurrentUser('id') userId: string, @Body() dto: AiSummarizeDto) {
    return this.aiService.summarize(userId, dto.text);
  }

  @Post('translate')
  async translate(@CurrentUser('id') userId: string, @Body() dto: AiTranslateDto) {
    return this.aiService.translate(userId, dto.text, dto.targetLanguage);
  }

  @Post('suggest')
  async suggest(@CurrentUser('id') userId: string, @Body() dto: AiSuggestDto) {
    return this.aiService.suggest(userId, dto.context);
  }
}
