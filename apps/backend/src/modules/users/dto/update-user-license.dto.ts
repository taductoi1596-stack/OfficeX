import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdateUserLicenseDto {
  @IsOptional()
  @IsIn(['PENDING', 'APPROVED', 'REJECTED', 'BLOCKED', 'UNLICENSED'])
  licenseStatus?: 'PENDING' | 'APPROVED' | 'REJECTED' | 'BLOCKED' | 'UNLICENSED';

  @IsOptional()
  @IsString()
  @MaxLength(64)
  planId?: string;

  @IsOptional()
  @IsBoolean()
  isActive?: boolean;

  @IsOptional()
  @IsDateString()
  expiresAt?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  durationDays?: number;
}
