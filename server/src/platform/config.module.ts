import { Global, Module } from '@nestjs/common';

import { Clock, SystemClock } from './clock';
import { loadConfig } from './config';

/** The injection token for the Config. */
export const CONFIG = Symbol('CONFIG');

/** Config and Clock, available to every module. */
@Global()
@Module({
  providers: [
    { provide: CONFIG, useFactory: () => loadConfig() },
    { provide: Clock, useClass: SystemClock },
  ],
  exports: [CONFIG, Clock],
})
export class ConfigModule {}
