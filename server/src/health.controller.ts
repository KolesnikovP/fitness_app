import { Controller, Get } from '@nestjs/common';

import { Public } from './common/decorators/public.decorator';

@Controller()
@Public()
export class HealthController {
  @Get('healthz')
  health(): { status: string } {
    return { status: 'ok' };
  }
}
