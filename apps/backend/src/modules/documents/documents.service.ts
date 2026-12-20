import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { ShareDocumentDto } from './dto/share-document.dto';
import { Permission, WorkspaceRole } from '@prisma/client';

function permissionToShareRole(permission: Permission): 'OWNER' | 'EDITOR' | 'VIEWER' {
  if (permission === Permission.OWNER) return 'OWNER';
  if (permission === Permission.WRITE) return 'EDITOR';
  return 'VIEWER';
}

@Injectable()
export class DocumentsService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, dto: CreateDocumentDto) {
    if (dto.workspaceId) {
      const member = await this.prisma.workspaceMember.findUnique({
        where: {
          workspaceId_userId: {
            workspaceId: dto.workspaceId,
            userId,
          },
        },
      });
      if (!member) {
        throw new ForbiddenException('You are not a member of this workspace');
      }
      if (member.role === WorkspaceRole.VIEWER) {
        throw new ForbiddenException('Viewers cannot create documents in this workspace');
      }
    }
    const doc = await this.prisma.document.create({
      data: {
        title: dto.title,
        type: dto.type,
        ownerId: userId,
        workspaceId: dto.workspaceId,
        content: dto.content ? dto.content : {},
        collaborators: {
          create: {
            userId,
            permission: Permission.OWNER,
          },
        },
      },
    });
    return doc;
  }

  async findAllForUser(userId: string) {
    return this.prisma.document.findMany({
      where: {
        isDeleted: false,
        collaborators: {
          some: { userId },
        },
      },
      orderBy: { updatedAt: 'desc' },
    });
  }

  async findOne(userId: string, id: string) {
    const doc = await this.prisma.document.findFirst({
      where: {
        id,
        isDeleted: false,
        collaborators: {
          some: { userId },
        },
      },
    });
    if (!doc) throw new NotFoundException('Document not found or access denied');
    return doc;
  }

  async update(userId: string, id: string, dto: UpdateDocumentDto) {
    const doc = await this.findOne(userId, id);
    
    // Check permission (simplified)
    const collab = await this.prisma.collaboration.findUnique({
      where: { documentId_userId: { documentId: id, userId } },
    });
    
    if (!collab || (collab.permission !== Permission.OWNER && collab.permission !== Permission.WRITE)) {
      throw new ForbiddenException('Not enough permissions to edit');
    }

    if (dto.fileKey !== undefined && dto.fileKey !== null && dto.fileKey !== doc.fileKey) {
      if (typeof dto.fileKey !== 'string') {
        throw new ForbiddenException('Invalid fileKey for this document');
      }
      const isOwner = userId === doc.ownerId;
      const ownerPrefix = `user-${doc.ownerId}/`;
      const editorPrefix = `user-${userId}/`;
      const matchedPrefix =
        isOwner && dto.fileKey.startsWith(ownerPrefix)
          ? ownerPrefix
          : dto.fileKey.startsWith(editorPrefix)
            ? editorPrefix
            : null;
      if (
        !matchedPrefix ||
        dto.fileKey.length <= matchedPrefix.length ||
        dto.fileKey.includes('..') ||
        dto.fileKey.includes('\\')
      ) {
        throw new ForbiddenException('Invalid fileKey for this document');
      }
    }

    return this.prisma.document.update({
      where: { id },
      data: {
        ...dto,
        version: { increment: 1 },
      },
    });
  }

  async softDelete(userId: string, id: string) {
    // Only owner can delete
    const doc = await this.findOne(userId, id);
    if (doc.ownerId !== userId) {
      throw new ForbiddenException('Only owner can delete documents');
    }

    return this.prisma.document.update({
      where: { id },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
      },
    });
  }

  async getCollaborators(userId: string, documentId: string) {
    await this.findOne(userId, documentId);
    const collaborators = await this.prisma.collaboration.findMany({
      where: { documentId },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
      orderBy: { lastAccessed: 'desc' },
    });

    return collaborators.map((c: any) => ({
      id: c.id,
      documentId: c.documentId,
      userId: c.userId,
      permission: c.permission,
      role: permissionToShareRole(c.permission),
      lastAccessed: c.lastAccessed,
      user: c.user,
    }));
  }

  async shareDocument(ownerId: string, documentId: string, dto: ShareDocumentDto) {
    const doc = await this.findOne(ownerId, documentId);
    if (doc.ownerId !== ownerId) {
      throw new ForbiddenException('Only the document owner can share this document');
    }

    const email = String(dto.email || '').trim().toLowerCase();
    const targetUser = await this.prisma.user.findUnique({
      where: { email },
      select: {
        id: true,
        email: true,
        displayName: true,
        avatarUrl: true,
      },
    });
    if (!targetUser) {
      throw new NotFoundException('User with that email was not found');
    }
    if (targetUser.id === doc.ownerId) {
      throw new ConflictException('Cannot change permissions of the document owner');
    }

    const permission = dto.role === 'EDITOR' ? Permission.WRITE : Permission.READ;
    const collab = await this.prisma.collaboration.upsert({
      where: {
        documentId_userId: {
          documentId,
          userId: targetUser.id,
        },
      },
      update: { permission },
      create: {
        documentId,
        userId: targetUser.id,
        permission,
      },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            displayName: true,
            avatarUrl: true,
          },
        },
      },
    });

    return {
      id: collab.id,
      documentId: collab.documentId,
      userId: collab.userId,
      permission: collab.permission,
      role: permissionToShareRole(collab.permission),
      user: collab.user,
    };
  }

  async removeCollaborator(ownerId: string, documentId: string, targetUserId: string) {
    const doc = await this.findOne(ownerId, documentId);
    if (doc.ownerId !== ownerId) {
      throw new ForbiddenException('Only the document owner can remove collaborators');
    }
    if (targetUserId === doc.ownerId) {
      throw new BadRequestException('Cannot remove the document owner');
    }

    const existing = await this.prisma.collaboration.findUnique({
      where: {
        documentId_userId: {
          documentId,
          userId: targetUserId,
        },
      },
    });
    if (!existing) {
      throw new NotFoundException('Collaborator not found');
    }

    await this.prisma.collaboration.delete({
      where: {
        documentId_userId: {
          documentId,
          userId: targetUserId,
        },
      },
    });

    return { success: true, removedUserId: targetUserId };
  }
}
