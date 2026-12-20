import { Transform } from 'class-transformer';
import { IsString, IsNotEmpty, MaxLength } from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class AiSummarizeDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  text: string;
}

export class AiTranslateDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  text: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  targetLanguage: string;
}

export class AiSuggestDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20000)
  context: string;
}
