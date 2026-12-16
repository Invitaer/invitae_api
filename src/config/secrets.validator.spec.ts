import { validateSecrets } from './secrets.validator';

/**
 * Task 1.6 — validates that WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN and
 * WHATSAPP_PHONE_NUMBER_ID are enforced as required secrets.
 */
describe('validateSecrets — WhatsApp Meta secrets', () => {
  const BASE_REQUIRED_ENV = {
    POSTGRES_HOST: 'localhost',
    POSTGRES_PORT: '5432',
    POSTGRES_USER: 'user',
    POSTGRES_PASSWORD: 'pass',
    POSTGRES_DB: 'db',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    JWT_SECRET: 'jwt-secret',
    WHATSAPP_API_URL: 'https://graph.facebook.com',
    WHATSAPP_API_TOKEN: 'api-token',
    SMS_API_URL: 'https://sms.example.com',
    SMS_API_TOKEN: 'sms-token',
    MAIL_HOST: 'smtp.example.com',
    MAIL_PORT: '587',
    MAIL_USER: 'user',
    MAIL_PASS: 'pass',
  };

  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV, ...BASE_REQUIRED_ENV };
    delete process.env.WHATSAPP_APP_SECRET;
    delete process.env.WHATSAPP_VERIFY_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
  });

  it('throws when WHATSAPP_APP_SECRET, WHATSAPP_VERIFY_TOKEN and WHATSAPP_PHONE_NUMBER_ID are missing', () => {
    expect(() => validateSecrets()).toThrow(/WHATSAPP_APP_SECRET/);
    expect(() => validateSecrets()).toThrow(/WHATSAPP_VERIFY_TOKEN/);
    expect(() => validateSecrets()).toThrow(/WHATSAPP_PHONE_NUMBER_ID/);
  });

  it('does not throw when all required secrets, including the WhatsApp Meta ones, are present', () => {
    process.env.WHATSAPP_APP_SECRET = 'app-secret';
    process.env.WHATSAPP_VERIFY_TOKEN = 'verify-token';
    process.env.WHATSAPP_PHONE_NUMBER_ID = 'phone-number-id';

    expect(() => validateSecrets()).not.toThrow();
  });
});

describe('validateSecrets — mail transport', () => {
  const BASE_ENV = {
    POSTGRES_HOST: 'localhost',
    POSTGRES_PORT: '5432',
    POSTGRES_USER: 'user',
    POSTGRES_PASSWORD: 'pass',
    POSTGRES_DB: 'db',
    DATABASE_URL: 'postgres://user:pass@localhost:5432/db',
    REDIS_HOST: 'localhost',
    REDIS_PORT: '6379',
    JWT_SECRET: 'jwt-secret',
    WHATSAPP_API_URL: 'https://graph.facebook.com',
    WHATSAPP_API_TOKEN: 'api-token',
    WHATSAPP_APP_SECRET: 'app-secret',
    WHATSAPP_VERIFY_TOKEN: 'verify-token',
    WHATSAPP_PHONE_NUMBER_ID: 'phone-number-id',
    SMS_API_URL: 'https://sms.example.com',
    SMS_API_TOKEN: 'sms-token',
  };
  const SMTP_ENV = {
    MAIL_HOST: 'smtp.example.com',
    MAIL_PORT: '587',
    MAIL_USER: 'user',
    MAIL_PASS: 'pass',
  };
  const MAIL_KEYS = [...Object.keys(SMTP_ENV), 'MAIL_TRANSPORT', 'MAIL_FROM', 'RESEND_API_KEY'];

  const ORIGINAL_ENV = process.env;

  beforeEach(() => {
    process.env = { ...ORIGINAL_ENV, ...BASE_ENV };
    for (const key of MAIL_KEYS) delete process.env[key];
  });

  afterEach(() => {
    process.env = ORIGINAL_ENV;
  });

  it('still requires the SMTP secrets when MAIL_TRANSPORT is unset', () => {
    expect(() => validateSecrets()).toThrow(/MAIL_HOST, MAIL_PORT, MAIL_USER, MAIL_PASS/);

    Object.assign(process.env, SMTP_ENV);
    expect(() => validateSecrets()).not.toThrow();
  });

  it('requires RESEND_API_KEY and MAIL_FROM, not the SMTP secrets, for MAIL_TRANSPORT=resend', () => {
    process.env.MAIL_TRANSPORT = 'resend';
    expect(() => validateSecrets()).toThrow(/Missing required secrets: RESEND_API_KEY, MAIL_FROM$/m);

    process.env.RESEND_API_KEY = 're_key';
    process.env.MAIL_FROM = 'Invitae <no-reply@invitae.test>';
    expect(() => validateSecrets()).not.toThrow();
  });

  it('rejects an unknown MAIL_TRANSPORT', () => {
    Object.assign(process.env, SMTP_ENV, { MAIL_TRANSPORT: 'ses' });

    expect(() => validateSecrets()).toThrow(/MAIL_TRANSPORT must be "smtp" or "resend"/);
  });
});
