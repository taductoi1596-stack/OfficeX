import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import * as fs from 'fs';
import { Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  AdminUpgradePlanDto,
  AiChatDto,
  ConfirmPaymentDto,
  CreatePaymentDto,
  ForgotPasswordDto,
  GoogleExchangeDto,
  GoogleLoginDto,
  ResetPasswordDto,
} from './dto/mobile.dto';
import { MobileService } from './mobile.service';

@Controller()
export class MobileController {
  constructor(private readonly mobileService: MobileService) {}

  @Public()
  @Throttle({ default: { limit: 20, ttl: 60000 } })
  @Post('auth/google')
  loginWithGoogle(@Body() dto: GoogleLoginDto) {
    return this.mobileService.loginWithGoogleIdToken(dto.idToken);
  }

  @Public()
  @Get('auth/google/desktop-config')
  getDesktopGoogleOAuthConfig() {
    return this.mobileService.getDesktopGoogleOAuthConfig();
  }

  @Public()
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Post('auth/google/exchange')
  exchangeGoogleCode(@Body() dto: GoogleExchangeDto) {
    return this.mobileService.exchangeGoogleAuthCode(dto);
  }

  @Public()
  @Throttle({ default: { limit: 5, ttl: 60000 } })
  @Post('auth/forgot-password')
  forgotPassword(@Body() dto: ForgotPasswordDto) {
    return this.mobileService.requestPasswordReset(dto.email);
  }

  @Public()
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('auth/reset-password')
  resetPassword(@Body() dto: ResetPasswordDto) {
    return this.mobileService.resetPasswordWithCode(dto.email, dto.code, dto.newPassword);
  }

  @UseGuards(JwtAuthGuard)
  @Get('license/status')
  getLicenseStatus(@CurrentUser('id') userId: string) {
    return this.mobileService.getLicenseStatus(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('license/upgrade')
  upgradePlanAdmin(
    @CurrentUser('id') userId: string,
    @CurrentUser('role') role: string,
    @Body() dto: AdminUpgradePlanDto,
  ) {
    return this.mobileService.upgradeAdminSelf(userId, role, dto.planId);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('payments')
  createPayment(
    @CurrentUser('id') userId: string,
    @Body() dto: CreatePaymentDto,
  ) {
    return this.mobileService.createPaymentRequest(userId, dto.planId);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('payments/:id/confirm-sent')
  confirmPaymentSent(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
    @Body() dto?: ConfirmPaymentDto,
  ) {
    return this.mobileService.confirmPaymentSent(userId, id, dto?.source);
  }

  @Public()
  @Throttle({ default: { limit: 60, ttl: 60000 } })
  @Post('payments/webhook')
  @HttpCode(HttpStatus.OK)
  paymentWebhook(
    @Headers('authorization') authHeader: string | undefined,
    @Headers('x-webhook-secret') secretHeader: string | undefined,
    @Body() body: Record<string, any>,
  ) {
    return this.mobileService.handlePaymentWebhook(authHeader, secretHeader, body);
  }

  @UseGuards(JwtAuthGuard)
  @Get('admin/payments')
  listAdminPayments(@CurrentUser('role') role: string) {
    return this.mobileService.listAdminPayments(role);
  }

  @UseGuards(JwtAuthGuard)
  @Post('admin/payments/:id/approve')
  approvePayment(
    @CurrentUser('role') role: string,
    @Param('id') id: string,
  ) {
    return this.mobileService.approveAdminPayment(role, id);
  }

  @UseGuards(JwtAuthGuard)
  @Post('admin/payments/:id/reject')
  rejectPayment(
    @CurrentUser('role') role: string,
    @Param('id') id: string,
  ) {
    return this.mobileService.rejectAdminPayment(role, id);
  }

  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 30, ttl: 60000 } })
  @Post('ai/chat')
  aiChat(
    @CurrentUser('id') userId: string,
    @Body() body: AiChatDto,
  ) {
    return this.mobileService.aiChatProxy(userId, body);
  }

  @Public()
  @Get('ota/manifest')
  getOtaManifest() {
    return this.mobileService.getOtaManifest();
  }

  @Public()
  @Get('ota/bundle')
  getOtaBundle(@Res() res: Response) {
    const bundle = this.mobileService.getOtaBundleFile();
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${bundle.filename}"`);
    res.setHeader('Content-Length', String(bundle.sizeBytes));
    const stream = fs.createReadStream(bundle.filePath);
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.on('error', () => {
      if (!res.headersSent) {
        res.status(500).json({ success: false, message: 'Failed to stream OTA bundle' });
      } else {
        res.end();
      }
    });
    stream.pipe(res);
  }

  @Public()
  @Get('mobile/version')
  getMobileVersion() {
    return this.mobileService.getMobileVersionInfo();
  }

  @Public()
  @Get('releases/latest/:platform')
  getLatestRelease(@Param('platform') platform: string) {
    return this.mobileService.getLatestReleaseInfo(platform);
  }
}
