import { Controller, Get } from '@nestjs/common';

import { Public } from './auth/auth.guard';

@Controller()
@Public()
export class HealthController {
  @Get('healthz')
  health(): { status: string } {
    return { status: 'ok' };
  }
}
