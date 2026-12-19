import { Controller, Get } from '@nestjs/common';
import { Public } from '../../common/decorators/public.decorator';

@Controller('health')
export class HealthController {
  @Public()
  @Get()
  root() {
    return { status: 'ok', service: 'talos-office-api', timestamp: new Date().toISOString() };
  }

  @Public()
  @Get('ready')
  check() {
    return { status: 'ok', service: 'talos-office-api', timestamp: new Date().toISOString() };
  }
}
