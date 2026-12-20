import { Injectable, UnauthorizedException, BadRequestException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../database/prisma.service';
import * as bcrypt from 'bcrypt';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { v4 as uuidv4 } from 'uuid';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  async register(dto: RegisterDto) {
    const email = String(dto.email || '').trim().toLowerCase();
    const existing = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      throw new BadRequestException('Email already in use');
    }

    const salt = await bcrypt.genSalt();
    const passwordHash = await bcrypt.hash(dto.password, salt);

    let user: any;
    try {
      user = await this.prisma.user.create({
        data: {
          email,
          passwordHash,
          displayName: dto.displayName.trim(),
          licenseStatus: 'PENDING',
          planId: 'trial_3d',
        },
      });
    } catch (err: any) {
      if (err?.code === 'P2002') {
        throw new BadRequestException('Email already in use');
      }
      throw err;
    }

    return {
      pending: true,
      message: 'Account created and awaiting admin approval',
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        licenseStatus: user.licenseStatus,
      },
    };
  }

  async login(dto: LoginDto) {
    const email = String(dto.email || '').trim().toLowerCase();
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.isActive) {
      throw new UnauthorizedException('Invalid credentials');
    }

    const status = String(user.licenseStatus || '').toUpperCase();
    if (status === 'BLOCKED' || status === 'REJECTED') {
      throw new UnauthorizedException('Tài khoản đã bị khóa hoặc từ chối.');
    }
    if (status && status !== 'APPROVED' && status !== 'UNLICENSED') {
      throw new UnauthorizedException('Account is awaiting license approval');
    }

    if (!user.passwordHash) {
      throw new UnauthorizedException('Tài khoản này đăng nhập bằng Google.');
    }

    const isMatch = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isMatch) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Update last login
    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    return this.generateTokens(user);
  }

  async logout(userId: string, refreshToken: string) {
    if (!refreshToken || typeof refreshToken !== 'string' || !refreshToken.trim()) {
      throw new BadRequestException('refreshToken is required');
    }
    await this.prisma.session.deleteMany({
      where: {
        userId,
        refreshToken: refreshToken.trim(),
      },
    });
    return { success: true };
  }

  async logoutAll(userId: string) {
    const result = await this.prisma.session.deleteMany({
      where: { userId },
    });
    return { success: true, revokedSessions: result?.count ?? 0 };
  }

  async refreshTokens(userId: string, refreshToken: string) {
    if (!userId || !refreshToken) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    const session = await this.prisma.session.findUnique({
      where: { refreshToken },
    });

    if (!session || session.userId !== userId || session.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    const role = String(user?.role || '').toUpperCase();
    const isAdmin = role === 'ADMIN' || role === 'SUPER_ADMIN';
    const status = String(user?.licenseStatus || '').toUpperCase();
    if (!user || !user.isActive || (!isAdmin && status && status !== 'APPROVED' && status !== 'UNLICENSED')) {
      throw new UnauthorizedException('User inactive or awaiting approval');
    }

    // Atomic rotation to prevent TOCTOU double-refresh 500 errors
    const del = await this.prisma.session.deleteMany({ where: { id: session.id, refreshToken } });
    if (del.count !== 1) {
      throw new UnauthorizedException('Refresh token already rotated');
    }

    return this.generateTokens(user);
  }

  private async generateTokens(user: any) {
    const payload = { sub: user.id, email: user.email, role: user.role };

    const accessToken = this.jwtService.sign(payload, {
      expiresIn: this.configService.get<string>('jwt.accessExpiry'),
      secret: this.configService.get<string>('jwt.secret'),
    });

    const refreshToken = uuidv4();
    const refreshExpiry = new Date();
    const rawRefresh = String(this.configService.get<string>('jwt.refreshExpiry') || '7d');
    const daysMatch = rawRefresh.match(/^(\d+)d$/i);
    refreshExpiry.setDate(refreshExpiry.getDate() + (daysMatch ? Math.max(1, parseInt(daysMatch[1], 10)) : 7));

    // Save session in DB (In real world, maybe Redis)
    await this.prisma.session.create({
      data: {
        userId: user.id,
        refreshToken,
        expiresAt: refreshExpiry,
      },
    });

    return {
      accessToken,
      refreshToken,
      user: {
        id: user.id,
        email: user.email,
        displayName: user.displayName,
        role: user.role,
      },
    };
  }
}
