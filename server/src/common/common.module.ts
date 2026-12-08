import { Global, Module } from '@nestjs/common';

import { Clock, SystemClock } from './clock';

/** The Clock, available to every module. */
@Global()
@Module({
  providers: [{ provide: Clock, useClass: SystemClock }],
  exports: [Clock],
})
export class CommonModule {}
