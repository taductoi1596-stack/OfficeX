import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PrismaService } from '../../database/prisma.service';
import { ChangePasswordDto } from './dto/change-password.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import { UpdateUserLicenseDto } from './dto/update-user-license.dto';

export const SAFE_USER_SELECT = {
  id: true,
  email: true,
  displayName: true,
  avatarUrl: true,
  role: true,
  isActive: true,
  licenseStatus: true,
  planId: true,
  approvedAt: true,
  expiresAt: true,
  licenseKey: true,
  createdAt: true,
  updatedAt: true,
  lastLoginAt: true,
} as const;

const MAX_DATE_MS = 8640000000000000;

function isAdminRole(role: unknown): boolean {
  const r = String(role || '').toUpperCase();
  return r === 'ADMIN' || r === 'SUPER_ADMIN';
}

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  private assertAdmin(actorRole: string) {
    if (!isAdminRole(actorRole)) {
      throw new ForbiddenException('Admin role required');
    }
  }

  async getProfile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });

    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateProfile(userId: string, dto: UpdateProfileDto) {
    const data: { displayName?: string; avatarUrl?: string | null } = {};
    if (dto.displayName !== undefined) {
      const trimmed = dto.displayName.trim();
      if (!trimmed) {
        throw new BadRequestException('displayName cannot be empty');
      }
      data.displayName = trimmed;
    }
    if (dto.avatarUrl !== undefined) {
      data.avatarUrl = dto.avatarUrl.trim();
    }
    if (Object.keys(data).length === 0) {
      return this.getProfile(userId);
    }

    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException('User not found');

    return this.prisma.user.update({
      where: { id: userId },
      data,
      select: SAFE_USER_SELECT,
    });
  }

  async changePassword(userId: string, dto: ChangePasswordDto) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (!user.passwordHash) {
      throw new BadRequestException('Tài khoản đăng nhập bằng Google chưa có mật khẩu. Vui lòng dùng mã xác nhận Email.');
    }

    const valid = await bcrypt.compare(dto.currentPassword, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedException('Mật khẩu hiện tại không chính xác.');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new BadRequestException('Mật khẩu mới phải khác mật khẩu hiện tại.');
    }

    const newHash = await bcrypt.hash(dto.newPassword, 10);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash: newHash },
    });
    await this.prisma.session.deleteMany({ where: { userId } });
    return { success: true, message: 'Đổi mật khẩu thành công. Vui lòng đăng nhập lại trên các thiết bị khác.' };
  }

  async listUsers(
    actorRole: string,
    opts?: { search?: string; status?: string; limit?: number; skip?: number },
  ) {
    this.assertAdmin(actorRole);

    const where: Record<string, any> = {};
    if (opts?.status && opts.status.trim()) {
      where.licenseStatus = opts.status.trim().toUpperCase();
    }
    if (opts?.search && opts.search.trim()) {
      const q = opts.search.trim();
      where.OR = [
        { email: { contains: q, mode: 'insensitive' } },
        { displayName: { contains: q, mode: 'insensitive' } },
      ];
    }

    const take = Math.min(Math.max(Number(opts?.limit) || 100, 1), 500);
    const skip = Math.max(Number(opts?.skip) || 0, 0);

    return this.prisma.user.findMany({
      where,
      select: SAFE_USER_SELECT,
      orderBy: { createdAt: 'desc' },
      take,
      skip,
    });
  }

  async updateUserLicense(
    actorRole: string,
    targetUserId: string,
    dto: UpdateUserLicenseDto,
  ) {
    this.assertAdmin(actorRole);

    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: SAFE_USER_SELECT,
    });
    if (!target) throw new NotFoundException('User not found');

    const data: Record<string, any> = {};
    if (dto.licenseStatus !== undefined) {
      const nextStatus = dto.licenseStatus.toUpperCase();
      data.licenseStatus = nextStatus;
      if (nextStatus === 'APPROVED') {
        data.approvedAt = new Date();
        data.isActive = dto.isActive !== undefined ? dto.isActive : true;
        if (!target.licenseKey) {
          data.licenseKey = `WPS-2026-${crypto.randomBytes(8).toString('hex').toUpperCase()}`;
        }
      } else if (nextStatus === 'BLOCKED' || nextStatus === 'REJECTED') {
        data.isActive = dto.isActive !== undefined ? dto.isActive : false;
      }
    }
    if (dto.planId !== undefined) {
      data.planId = dto.planId.trim();
    }
    if (dto.isActive !== undefined) {
      data.isActive = dto.isActive;
    }
    if (dto.expiresAt !== undefined) {
      const parsed = new Date(dto.expiresAt);
      if (!Number.isFinite(parsed.getTime())) {
        throw new BadRequestException('Invalid expiresAt date');
      }
      data.expiresAt = parsed;
    } else if (dto.durationDays !== undefined) {
      const currentMs = target.expiresAt instanceof Date ? target.expiresAt.getTime() : 0;
      const baseMs = Math.max(Number.isFinite(currentMs) ? currentMs : 0, Date.now());
      data.expiresAt = new Date(Math.min(baseMs + dto.durationDays * 86400000, MAX_DATE_MS));
    }

    if (Object.keys(data).length === 0) {
      return target;
    }

    const updated = await this.prisma.user.update({
      where: { id: targetUserId },
      data,
      select: SAFE_USER_SELECT,
    });

    if (data.isActive === false || data.licenseStatus === 'BLOCKED' || data.licenseStatus === 'REJECTED') {
      await this.prisma.session.deleteMany({ where: { userId: targetUserId } }).catch(() => {});
    }

    return updated;
  }

  async deleteUser(actorRole: string, actorId: string, targetUserId: string) {
    this.assertAdmin(actorRole);

    if (actorId === targetUserId) {
      throw new ForbiddenException('Cannot delete your own admin account');
    }

    const target = await this.prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, role: true },
    });
    if (!target) throw new NotFoundException('User not found');

    if (isAdminRole(target.role)) {
      throw new ForbiddenException('Cannot delete an admin account');
    }

    const ownedDocs = await this.prisma.document.count({ where: { ownerId: targetUserId } });
    if (ownedDocs > 0) {
      throw new ConflictException('Cannot delete user with dependent documents');
    }

    try {
      await this.prisma.session.deleteMany({ where: { userId: targetUserId } });
      await this.prisma.collaboration.deleteMany({ where: { userId: targetUserId } });
      await this.prisma.workspaceMember.deleteMany({ where: { userId: targetUserId } });
      await this.prisma.user.delete({ where: { id: targetUserId } });
      return { success: true, deletedId: targetUserId };
    } catch (err: any) {
      if (err?.code === 'P2014' || err?.code === 'P2003') {
        throw new ConflictException('Cannot delete user with dependent documents');
      }
      throw err;
    }
  }
}
