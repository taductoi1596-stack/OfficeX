import { Body, Controller, Get, Param, Post, UseGuards } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { MobileService } from './mobile.service';

@Controller()
export class MobileController {
  constructor(private readonly mobileService: MobileService) {}

  @Public()
  @Post('auth/google')
  loginWithGoogle(@Body('idToken') idToken: string) {
    return this.mobileService.loginWithGoogleIdToken(idToken);
  }

  @Public()
  @Post('auth/forgot-password')
  forgotPassword(@Body('email') email: string) {
    return this.mobileService.requestPasswordReset(email);
  }

  @Public()
  @Post('auth/reset-password')
  resetPassword(
    @Body('email') email: string,
    @Body('code') code: string,
    @Body('newPassword') newPassword: string,
  ) {
    return this.mobileService.resetPasswordWithCode(email, code, newPassword);
  }

  @UseGuards(JwtAuthGuard)
  @Get('license/status')
  getLicenseStatus(@CurrentUser('id') userId: string) {
    return this.mobileService.getLicenseStatus(userId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('payments')
  createPayment(
    @CurrentUser('id') userId: string,
    @Body('planId') planId: string,
  ) {
    return this.mobileService.createPaymentRequest(userId, planId);
  }

  @UseGuards(JwtAuthGuard)
  @Post('payments/:id/confirm-sent')
  confirmPaymentSent(
    @CurrentUser('id') userId: string,
    @Param('id') id: string,
  ) {
    return this.mobileService.confirmPaymentSent(userId, id);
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
  @Post('ai/chat')
  aiChat(
    @CurrentUser('id') userId: string,
    @Body() body: { appId?: string; messages: Array<{ role: string; content: string }>; model?: string; temperature?: number },
  ) {
    return this.mobileService.aiChatProxy(userId, body);
  }

  @Public()
  @Get('mobile/version')
  getMobileVersion() {
    return this.mobileService.getMobileVersionInfo();
  }
}
