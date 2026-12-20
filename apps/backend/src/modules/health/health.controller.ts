import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';
import { PrismaService } from '../../database/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  private async pingDatabase(): Promise<{ db: 'up' | 'down'; latencyMs: number }> {
    const startedAt = Date.now();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const timeoutPromise = new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('Database ping timeout')), 3000);
      });
      await Promise.race([
        (this.prisma as any).$runCommandRaw({ ping: 1 }),
        timeoutPromise,
      ]);
      return { db: 'up', latencyMs: Date.now() - startedAt };
    } catch {
      return { db: 'down', latencyMs: Date.now() - startedAt };
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  @Public()
  @Get()
  async root() {
    const { db, latencyMs } = await this.pingDatabase();
    return {
      status: db === 'up' ? 'ok' : 'degraded',
      service: 'talos-office-api',
      db,
      latencyMs,
      timestamp: new Date().toISOString(),
    };
  }

  @Public()
  @Get('ready')
  async check() {
    const { db, latencyMs } = await this.pingDatabase();
    const timestamp = new Date().toISOString();
    if (db !== 'up') {
      throw new ServiceUnavailableException({
        status: 'error',
        service: 'talos-office-api',
        db: 'down',
        latencyMs,
        timestamp,
        message: 'Database is unavailable',
      });
    }
    return {
      status: 'ok',
      service: 'talos-office-api',
      db,
      latencyMs,
      timestamp,
    };
  }
}
