import type { Account } from '@fitness/contracts';

/**
 * What other modules may know about accounts, without reading the accounts
 * table (ADR 0001). AuthModule exports it.
 */
export interface Accounts {
  /** The account, or undefined if there is none with that ID. */
  accountById(id: string): Promise<Account | undefined>;
}

/** The injection token for Accounts. */
export const ACCOUNTS = Symbol('ACCOUNTS');
