import { forwardRef, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';

import { DatabaseModule } from '../database/database.module';
import { UserModule } from '../user/user.module';
import { ACCOUNTS } from './accounts';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { Tokens } from './tokens';

/**
 * Owns the accounts table. Exports Accounts, and guards every route that
 * isn't @Public(). It needs the user module's ProfileCreator, and the user
 * module needs its Accounts, hence the forwardRef.
 */
@Module({
  imports: [DatabaseModule, JwtModule.register({}), forwardRef(() => UserModule)],
  controllers: [AuthController],
  providers: [
    AuthService,
    Tokens,
    { provide: ACCOUNTS, useExisting: AuthService },
    { provide: APP_GUARD, useClass: AuthGuard },
  ],
  exports: [ACCOUNTS],
})
export class AuthModule {}
