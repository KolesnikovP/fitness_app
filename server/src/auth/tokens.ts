import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';

import type { Env } from '../config/env';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Issues and verifies HS256 JWT bearer tokens whose subject is the account
 * ID (ADR 0002), valid for TOKEN_TTL_SECONDS. Tokens use
 * the real time, not the Clock: a test that pins the Clock still gets
 * tokens that are valid now.
 */
@Injectable()
export class Tokens {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  private get secret(): string {
    return this.config.get('JWT_SECRET', { infer: true });
  }

  issue(accountId: string): Promise<string> {
    // The claims are sub, iat and exp, in whole seconds.
    return this.jwt.signAsync(
      { sub: accountId },
      { secret: this.secret, algorithm: 'HS256', expiresIn: this.config.get('TOKEN_TTL_SECONDS', { infer: true }) },
    );
  }

  /**
   * Checks the signature, algorithm and expiry, and returns the account ID
   * the token was issued for, or undefined if it isn't valid.
   */
  async verify(token: string): Promise<string | undefined> {
    let claims: { sub?: unknown; exp?: unknown };
    try {
      claims = await this.jwt.verifyAsync(token, { secret: this.secret, algorithms: ['HS256'] });
    } catch {
      return undefined;
    }
    // A token must expire; jsonwebtoken only checks an expiry that is there.
    if (typeof claims.exp !== 'number') return undefined;
    if (typeof claims.sub !== 'string' || !UUID.test(claims.sub)) return undefined;
    return claims.sub.toLowerCase();
  }
}
