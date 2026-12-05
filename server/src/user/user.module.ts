import { forwardRef, Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PROFILE_CREATOR } from '../auth/profile-creator';
import { DatabaseModule } from '../platform/db/database';
import { ProfileCreatorService } from './profile-creator.service';
import { UserController } from './user.controller';
import { UserService } from './user.service';

/**
 * Owns the profiles and profile_avatars tables. Exports the ProfileCreator
 * the auth module signs Users up with, and reads emails through its
 * Accounts, hence the forwardRef.
 */
@Module({
  imports: [DatabaseModule, forwardRef(() => AuthModule)],
  controllers: [UserController],
  providers: [UserService, ProfileCreatorService, { provide: PROFILE_CREATOR, useExisting: ProfileCreatorService }],
  exports: [PROFILE_CREATOR],
})
export class UserModule {}
