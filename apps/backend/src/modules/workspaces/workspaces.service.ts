import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';
import { CreateWorkspaceDto } from './dto/create-workspace.dto';
import { UpdateWorkspaceDto } from './dto/update-workspace.dto';
import { AddMemberDto } from './dto/add-member.dto';
import { UpdateWorkspaceMemberDto } from './dto/update-workspace-member.dto';
import { WorkspaceRole } from '@prisma/client';

@Injectable()
export class WorkspacesService {
  constructor(private prisma: PrismaService) {}

  async create(userId: string, dto: CreateWorkspaceDto) {
    return this.prisma.workspace.create({
      data: {
        name: dto.name,
        description: dto.description,
        members: {
          create: {
            userId,
            role: WorkspaceRole.OWNER,
          },
        },
      },
    });
  }

  async findAllForUser(userId: string) {
    return this.prisma.workspace.findMany({
      where: {
        members: {
          some: { userId },
        },
      },
    });
  }

  async getWorkspaceDetails(userId: string, workspaceId: string) {
    const workspace = await this.prisma.workspace.findFirst({
      where: {
        id: workspaceId,
        members: {
          some: { userId },
        },
      },
      include: {
        members: {
          include: {
            user: {
              select: { id: true, email: true, displayName: true },
            },
          },
        },
      },
    });
    
    if (!workspace) throw new NotFoundException('Workspace not found or access denied');
    return workspace;
  }

  async addMember(ownerId: string, workspaceId: string, dto: AddMemberDto) {
    const ownerMembership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: ownerId } },
    });

    if (!ownerMembership || ownerMembership.role !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only owners can add members');
    }

    const targetUser = await this.prisma.user.findUnique({ where: { id: dto.userId } });
    if (!targetUser) {
      throw new NotFoundException('User not found');
    }

    const existing = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: dto.userId } },
    });
    if (existing) {
      throw new ConflictException('User is already a member of this workspace');
    }

    try {
      return await this.prisma.workspaceMember.create({
        data: {
          workspaceId,
          userId: dto.userId,
          role: dto.role,
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new ConflictException('User is already a member of this workspace');
      }
      throw err;
    }
  }

  private async assertOwner(userId: string, workspaceId: string) {
    const membership = await this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!membership || membership.role !== WorkspaceRole.OWNER) {
      throw new ForbiddenException('Only workspace owners can perform this action');
    }
    return membership;
  }

  private async findWorkspaceMember(workspaceId: string, memberIdOrUserId: string) {
    const byId = await this.prisma.workspaceMember.findFirst({
      where: { id: memberIdOrUserId, workspaceId },
    });
    if (byId) return byId;
    return this.prisma.workspaceMember.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: memberIdOrUserId } },
    });
  }

  async updateWorkspace(userId: string, workspaceId: string, dto: UpdateWorkspaceDto) {
    await this.assertOwner(userId, workspaceId);

    const data: { name?: string; description?: string } = {};
    if (dto.name !== undefined) {
      const trimmed = dto.name.trim();
      if (!trimmed) throw new BadRequestException('Workspace name cannot be empty');
      data.name = trimmed;
    }
    if (dto.description !== undefined) {
      data.description = dto.description.trim();
    }

    const existing = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!existing) throw new NotFoundException('Workspace not found');

    if (Object.keys(data).length === 0) return existing;

    return this.prisma.workspace.update({
      where: { id: workspaceId },
      data,
    });
  }

  async deleteWorkspace(userId: string, workspaceId: string) {
    await this.assertOwner(userId, workspaceId);

    const existing = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!existing) throw new NotFoundException('Workspace not found');

    await this.prisma.workspaceMember.deleteMany({ where: { workspaceId } });
    await this.prisma.workspace.delete({ where: { id: workspaceId } });
    return { success: true, deletedId: workspaceId };
  }

  async updateMemberRole(
    ownerId: string,
    workspaceId: string,
    memberId: string,
    dto: UpdateWorkspaceMemberDto,
  ) {
    await this.assertOwner(ownerId, workspaceId);

    const target = await this.findWorkspaceMember(workspaceId, memberId);
    if (!target) throw new NotFoundException('Workspace member not found');

    if (target.role === WorkspaceRole.OWNER && dto.role !== WorkspaceRole.OWNER) {
      const ownerCount = await this.prisma.workspaceMember.count({
        where: { workspaceId, role: WorkspaceRole.OWNER },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException('Cannot demote the last owner of the workspace');
      }
    }

    return this.prisma.workspaceMember.update({
      where: { id: target.id },
      data: { role: dto.role },
    });
  }

  async removeMember(ownerId: string, workspaceId: string, memberId: string) {
    await this.assertOwner(ownerId, workspaceId);

    const target = await this.findWorkspaceMember(workspaceId, memberId);
    if (!target) throw new NotFoundException('Workspace member not found');

    if (target.role === WorkspaceRole.OWNER) {
      const ownerCount = await this.prisma.workspaceMember.count({
        where: { workspaceId, role: WorkspaceRole.OWNER },
      });
      if (ownerCount <= 1) {
        throw new BadRequestException('Cannot remove the last owner of the workspace');
      }
    }

    await this.prisma.workspaceMember.delete({ where: { id: target.id } });
    return { success: true, removedMemberId: target.id };
  }
}
