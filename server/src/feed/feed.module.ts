import { Module } from '@nestjs/common';

import { DatabaseModule } from '../database/database.module';
import { WorkoutModule } from '../workout/workout.module';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';

/**
 * Owns the posts and post_photos tables. Reads Sessions through the workout
 * module's Sessions.
 */
@Module({
  imports: [DatabaseModule, WorkoutModule],
  controllers: [FeedController],
  providers: [FeedService],
})
export class FeedModule {}
