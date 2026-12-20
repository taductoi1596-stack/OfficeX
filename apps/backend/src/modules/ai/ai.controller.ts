import { Controller, Post, Body, UseGuards } from '@nestjs/common';
import { AiService } from './ai.service';
import { AiSummarizeDto, AiTranslateDto, AiSuggestDto } from './dto/ai-request.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LicenseGuard } from '../auth/guards/license.guard';

@Controller('ai')
@UseGuards(JwtAuthGuard, LicenseGuard)
export class AiController {
  constructor(private readonly aiService: AiService) {}

  @Post('summarize')
  async summarize(@Body() dto: AiSummarizeDto) {
    return this.aiService.summarize(dto.text);
  }

  @Post('translate')
  async translate(@Body() dto: AiTranslateDto) {
    return this.aiService.translate(dto.text, dto.targetLanguage);
  }

  @Post('suggest')
  async suggest(@Body() dto: AiSuggestDto) {
    return this.aiService.suggest(dto.context);
  }
}
