import { Inject, Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';

import { CONFIG } from '../platform/config.module';
import type { Config } from '../platform/config';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Issues and verifies HS256 JWT bearer tokens whose subject is the account
 * ID, with the same claims, TTL and secret as the Go API's token.go, so a
 * token either API issued is accepted by the other (ADR 0002). Tokens use
 * the real time, not the Clock: a test that pins the Clock still gets
 * tokens that are valid now.
 */
@Injectable()
export class Tokens {
  constructor(
    private readonly jwt: JwtService,
    @Inject(CONFIG) private readonly config: Config,
  ) {}

  issue(accountId: string): Promise<string> {
    // Go's claims are sub, iat and exp, in whole seconds.
    return this.jwt.signAsync(
      { sub: accountId },
      { secret: this.config.jwtSecret, algorithm: 'HS256', expiresIn: Math.floor(this.config.tokenTtlMs / 1000) },
    );
  }

  /**
   * Checks the signature, algorithm and expiry, and returns the account ID
   * the token was issued for, or undefined if it isn't valid.
   */
  async verify(token: string): Promise<string | undefined> {
    let claims: { sub?: unknown; exp?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token, { secret: this.config.jwtSecret, algorithms: ['HS256'] });
    } catch {
      return undefined;
    }
    // Go required an expiry; jsonwebtoken only checks one that is there.
    if (typeof claims.exp !== 'number') return undefined;
    if (typeof claims.sub !== 'string' || !UUID.test(claims.sub)) return undefined;
    return claims.sub.toLowerCase();
  }
}
