import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';

@Injectable()
export class LicenseGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const req = context.switchToHttp().getRequest();
    const reqUser = req.user;
    if (!reqUser?.id) {
      throw new ForbiddenException('LICENSE_REQUIRED');
    }

    const user = await this.prisma.user.findUnique({ where: { id: reqUser.id } });
    if (!user || !user.isActive) {
      throw new ForbiddenException('LICENSE_REQUIRED');
    }

    const role = String(user.role || '').toUpperCase();
    if (role === 'ADMIN' || role === 'SUPER_ADMIN') {
      return true;
    }

    const status = String(user.licenseStatus || '').toUpperCase();
    if (status !== 'APPROVED') {
      throw new ForbiddenException('LICENSE_REQUIRED');
    }

    const expMs = user.expiresAt instanceof Date ? user.expiresAt.getTime() : 0;
    if (!Number.isFinite(expMs) || expMs <= Date.now()) {
      throw new ForbiddenException('LICENSE_REQUIRED');
    }

    return true;
  }
}
