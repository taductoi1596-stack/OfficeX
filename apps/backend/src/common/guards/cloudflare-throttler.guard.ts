import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';

@Injectable()
export class CloudflareThrottlerGuard extends ThrottlerGuard {
  protected async getTracker(req: Record<string, any>): Promise<string> {
    const remoteAddr = String(req?.socket?.remoteAddress || '');
    const isLoopback =
      remoteAddr === '127.0.0.1' ||
      remoteAddr === '::1' ||
      remoteAddr === '::ffff:127.0.0.1';
    if (isLoopback) {
      const cfIp = req?.headers?.['cf-connecting-ip'];
      if (typeof cfIp === 'string' && cfIp.trim()) {
        return cfIp.trim();
      }
      const xff = req?.headers?.['x-forwarded-for'];
      if (typeof xff === 'string' && xff.trim()) {
        return xff.split(',')[0].trim();
      }
    }
    return req?.ips?.length ? req.ips[0] : req?.ip || remoteAddr || 'unknown';
  }
}
