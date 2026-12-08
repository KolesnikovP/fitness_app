import { Injectable } from '@nestjs/common';

/**
 * Where server code reads the current time. Inject it rather than calling
 * `new Date()` or `Date.now()` (an ESLint rule enforces this), so tests can
 * pin the time with startApp({ now }).
 */
export abstract class Clock {
  abstract now(): Date;
}

@Injectable()
export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}

/** A clock stopped at one instant. */
export class FixedClock extends Clock {
  constructor(private readonly instant: Date) {
    super();
  }

  now(): Date {
    return new Date(this.instant.getTime());
  }
}
