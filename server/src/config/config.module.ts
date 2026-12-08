import { ConfigModule } from '@nestjs/config';

import { envSchema } from './env';

/**
 * The settings, from process.env, checked against envSchema. Every module
 * can inject `ConfigService<Env, true>`.
 */
export const AppConfigModule = ConfigModule.forRoot({
  isGlobal: true,
  ignoreEnvFile: true,
  validationSchema: envSchema,
});
