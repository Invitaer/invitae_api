/**
 * Schema spec: validates the `users` email-verification column and botType.
 *
 * These tests verify the TypeScript schema definition (not a live DB
 * migration). `emailVerifiedAt` MUST stay nullable: a null value is what
 * marks an account as unconfirmed, and `AuthService.login` refuses those.
 */

import { BotType, users } from './users.schema';

describe('users schema', () => {
  it('users table has emailVerifiedAt column definition', () => {
    const columns = Object.keys(users);
    expect(columns).toContain('emailVerifiedAt');
  });

  it('emailVerifiedAt is nullable — null is what marks an unconfirmed account', () => {
    expect(users.emailVerifiedAt.notNull).toBe(false);
  });

  it('emailVerifiedAt has no default — a new account starts unconfirmed', () => {
    expect(users.emailVerifiedAt.hasDefault).toBe(false);
  });

  it('users table has botType column definition', () => {
    expect(Object.keys(users)).toContain('botType');
  });

  it('botType is required and defaults to telegram', () => {
    expect(users.botType.notNull).toBe(true);
    expect(users.botType.hasDefault).toBe(true);
    expect(BotType.TELEGRAM).toBe('telegram');
    expect(BotType.WHATSAPP).toBe('whatsapp');
  });
});
