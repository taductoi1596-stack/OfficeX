import { BadRequestException, Controller, ForbiddenException, Get, Query, UseGuards } from '@nestjs/common';
import { StorageService } from './storage.service';
import { PrismaService } from '../../database/prisma.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LicenseGuard } from '../auth/guards/license.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { v4 as uuidv4 } from 'uuid';

@UseGuards(JwtAuthGuard, LicenseGuard)
@Controller('storage')
export class StorageController {
  constructor(
    private readonly storageService: StorageService,
    private readonly prisma: PrismaService,
  ) {}

  @Get('upload-url')
  async getUploadUrl(
    @CurrentUser('id') userId: string,
    @Query('filename') filename: string,
  ) {
    if (!filename || typeof filename !== 'string' || !filename.trim()) {
      throw new BadRequestException('filename query parameter is required');
    }
    const ALLOWED_EXTS = new Set([
      'docx', 'doc', 'xlsx', 'xls', 'csv', 'pptx', 'ppt', 'pdf',
      'txt', 'md', 'rtf', 'odt', 'ods', 'odp', 'oxdoc', 'zip',
      'png', 'jpg', 'jpeg', 'webp', 'gif',
    ]);
    const cleanName = filename.trim();
    const dotIdx = cleanName.lastIndexOf('.');
    const rawExt = dotIdx > 0 ? cleanName.slice(dotIdx + 1).replace(/[^a-zA-Z0-9]/g, '').toLowerCase() : '';
    const extension = rawExt && ALLOWED_EXTS.has(rawExt) ? rawExt : 'bin';
    const objectKey = `user-${userId}/${uuidv4()}.${extension}`;
    const url = await this.storageService.getPresignedUploadUrl(objectKey);
    
    return { uploadUrl: url, fileKey: objectKey };
  }

  @Get('download-url')
  async getDownloadUrl(
    @CurrentUser('id') userId: string,
    @Query('fileKey') fileKey: string,
  ) {
    if (!fileKey || typeof fileKey !== 'string' || fileKey.includes('..')) {
      throw new BadRequestException('Invalid fileKey');
    }
    const expectedPrefix = `user-${userId}/`;
    if (!fileKey.startsWith(expectedPrefix)) {
      const sharedDoc = await this.prisma.document.findFirst({
        where: {
          fileKey,
          isDeleted: false,
          OR: [
            { ownerId: userId },
            { collaborators: { some: { userId } } },
          ],
        },
        select: { id: true },
      });
      if (!sharedDoc) {
        throw new ForbiddenException('Access denied to requested file');
      }
    }
    const url = await this.storageService.getPresignedDownloadUrl(fileKey);
    return { downloadUrl: url };
  }
}
