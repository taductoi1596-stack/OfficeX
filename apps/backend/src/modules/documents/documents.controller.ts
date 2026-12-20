import { Controller, Get, Post, Body, Patch, Param, Delete, UseGuards } from '@nestjs/common';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { ShareDocumentDto } from './dto/share-document.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { LicenseGuard } from '../auth/guards/license.guard';
import { CurrentUser } from '../../common/decorators/current-user.decorator';

@UseGuards(JwtAuthGuard, LicenseGuard)
@Controller('documents')
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  create(@CurrentUser('id') userId: string, @Body() createDocumentDto: CreateDocumentDto) {
    return this.documentsService.create(userId, createDocumentDto);
  }

  @Get()
  findAll(@CurrentUser('id') userId: string) {
    return this.documentsService.findAllForUser(userId);
  }

  @Get(':id')
  findOne(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.documentsService.findOne(userId, id);
  }

  @Get(':id/collaborators')
  getCollaborators(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.documentsService.getCollaborators(userId, id);
  }

  @Post(':id/share')
  share(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() shareDocumentDto: ShareDocumentDto,
  ) {
    return this.documentsService.shareDocument(userId, id, shareDocumentDto);
  }

  @Delete(':id/collaborators/:targetUserId')
  removeCollaborator(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Param('targetUserId') targetUserId: string,
  ) {
    return this.documentsService.removeCollaborator(userId, id, targetUserId);
  }

  @Patch(':id')
  update(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() updateDocumentDto: UpdateDocumentDto,
  ) {
    return this.documentsService.update(userId, id, updateDocumentDto);
  }

  @Delete(':id')
  remove(@CurrentUser('id') userId: string, @Param('id') id: string) {
    return this.documentsService.softDelete(userId, id);
  }
}
