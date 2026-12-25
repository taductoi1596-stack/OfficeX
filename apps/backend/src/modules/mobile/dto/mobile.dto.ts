import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';

export class GoogleLoginDto {
  @IsString()
  @MinLength(20)
  @MaxLength(4096)
  idToken!: string;
}

export class GoogleExchangeDto {
  @IsString()
  @MinLength(8)
  @MaxLength(2048)
  code!: string;

  @IsString()
  @Matches(/^http:\/\/(127\.0\.0\.1|localhost):\d{2,5}\/oauth\/callback$/, {
    message: 'redirectUri không hợp lệ.',
  })
  redirectUri!: string;

  @IsString()
  @MinLength(32)
  @MaxLength(256)
  codeVerifier!: string;
}

export class ConfirmPaymentDto {
  @IsOptional()
  @IsString()
  @IsIn(['desktop', 'android'])
  source?: 'desktop' | 'android';
}

export class AdminUpgradePlanDto {
  @IsString()
  @IsIn(['1m', '3m', '6m', '1y'], { message: 'Gói bản quyền không hợp lệ.' })
  planId!: string;
}

export class ForgotPasswordDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto {
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Mã xác nhận phải gồm đúng 6 chữ số.' })
  code!: string;

  @IsString()
  @MinLength(6, { message: 'Mật khẩu mới tối thiểu 6 ký tự.' })
  @MaxLength(128)
  newPassword!: string;
}

export class CreatePaymentDto {
  @IsString()
  @IsIn(['1m', '3m', '6m', '1y'], { message: 'Gói bản quyền không hợp lệ.' })
  planId!: string;
}

export class AiMessageDto {
  @IsString()
  @IsIn(['system', 'user', 'assistant'])
  role!: string;

  @IsString()
  @MaxLength(12000)
  content!: string;
}

export class AiChatDto {
  @IsOptional()
  @IsString()
  @IsIn(['word', 'excel', 'powerpoint', 'ai'])
  appId?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => AiMessageDto)
  messages!: AiMessageDto[];

  @IsOptional()
  @IsString()
  @MaxLength(120)
  model?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(2)
  temperature?: number;
}
