import { Inject, Injectable } from '@nestjs/common';
import type { Account, AuthResponse } from '@fitness/contracts';
import bcrypt from 'bcryptjs';
import { sql } from 'kysely';

import { type Database, InjectDatabase } from '../database/database.module';
import { ApiError } from '../common/exceptions/api-error';
import { trimSpace } from '../common/utils/text';
import type { Accounts } from './accounts';
import { isEmailAddress } from './email';
import { PROFILE_CREATOR, type ProfileCreator } from './profile-creator';
import { Tokens } from './tokens';

const MIN_PASSWORD_LENGTH = 8;
/** bcrypt ignores anything past 72 bytes. */
const MAX_PASSWORD_BYTES = 72;
/** Go's bcrypt.DefaultCost. */
const BCRYPT_COST = 10;

/**
 * Compared against when the email is unknown, so a failed login takes about
 * as long whether or not the account exists.
 */
const dummyHash = bcrypt.hashSync('dummy-password', BCRYPT_COST);

/** Owns accounts: sign-up, login and bearer tokens. Ported from backend/internal/auth/service.go. */
@Injectable()
export class AuthService implements Accounts {
  constructor(
    @InjectDatabase() private readonly db: Database,
    private readonly tokens: Tokens,
    @Inject(PROFILE_CREATOR) private readonly profiles: ProfileCreator,
  ) {}

  /** Creates an account and its Profile, and returns a token for it. */
  async signUp(rawEmail: string, password: string): Promise<AuthResponse> {
    const email = trimSpace(rawEmail);
    if (!isEmailAddress(email)) {
      throw new ApiError(400, 'invalid_email', 'Enter a valid email address.');
    }
    // Go measured the password in bytes.
    const bytes = Buffer.byteLength(password, 'utf8');
    if (bytes < MIN_PASSWORD_LENGTH || bytes > MAX_PASSWORD_BYTES) {
      throw new ApiError(400, 'invalid_password', 'Password must be 8 to 72 characters.');
    }

    const hash = await bcrypt.hash(password, BCRYPT_COST);
    let account: Account;
    try {
      account = await this.db.transaction().execute(async (trx) => {
        const row = await trx
          .insertInto('accounts')
          .values({ email, password_hash: hash })
          .returning(['id', 'email'])
          .executeTakeFirstOrThrow();
        await this.profiles.createProfile(trx, row.id);
        return row;
      });
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ApiError(409, 'email_taken', 'An account with this email already exists.');
      }
      throw err;
    }

    return { token: await this.tokens.issue(account.id), account: { id: account.id, email: account.email } };
  }

  /**
   * Checks the email and password and returns a fresh token. A wrong password and
   * an unknown email are the same error.
   */
  async logIn(email: string, password: string): Promise<AuthResponse> {
    const row = await this.db
      .selectFrom('accounts')
      .select(['id', 'email', 'password_hash'])
      .where(sql<string>`lower(email)`, '=', sql<string>`lower(${trimSpace(email)})`)
      .executeTakeFirst();
    const matches = await bcrypt.compare(password, row?.password_hash ?? dummyHash);
    if (!row || !matches) {
      throw new ApiError(401, 'invalid_credentials', 'Email or password is incorrect.');
    }
    return { token: await this.tokens.issue(row.id), account: { id: row.id, email: row.email } };
  }

  async accountById(id: string): Promise<Account | undefined> {
    return this.db.selectFrom('accounts').select(['id', 'email']).where('id', '=', id).executeTakeFirst();
  }
}

function isUniqueViolation(err: unknown): boolean {
  return (err as { code?: unknown } | null)?.code === '23505';
}
