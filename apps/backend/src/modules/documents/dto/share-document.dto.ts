import { IsEmail, IsIn, IsString } from 'class-validator';

export class ShareDocumentDto {
  @IsEmail()
  email!: string;

  @IsString()
  @IsIn(['VIEWER', 'EDITOR'])
  role!: 'VIEWER' | 'EDITOR';
}
