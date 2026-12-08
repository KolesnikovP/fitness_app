import { forwardRef, Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module';
import { PROFILE_CREATOR } from '../auth/profile-creator';
import { DatabaseModule } from '../database/database.module';
import { WorkoutModule } from '../workout/workout.module';
import { ProfileCreatorService } from './profile-creator.service';
import { PROFILES, ProfilesService } from './profiles';
import { UserController } from './user.controller';
import { UserService } from './user.service';

/**
 * Owns the profiles and profile_avatars tables. Exports the ProfileCreator
 * the auth module signs Users up with, and reads emails through its
 * Accounts, hence a forwardRef. Exports Profiles, for the workout module,
 * and serves Profile counts through its Workouts, hence another.
 */
@Module({
  imports: [DatabaseModule, forwardRef(() => AuthModule), forwardRef(() => WorkoutModule)],
  controllers: [UserController],
  providers: [
    UserService,
    ProfileCreatorService,
    ProfilesService,
    { provide: PROFILE_CREATOR, useExisting: ProfileCreatorService },
    { provide: PROFILES, useExisting: ProfilesService },
  ],
  exports: [PROFILE_CREATOR, PROFILES],
})
export class UserModule {}
