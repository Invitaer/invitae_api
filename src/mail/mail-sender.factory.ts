import { MailSender } from './mail-sender.port';
import { ResendHttpMailSender } from './resend-http-mail.sender';
import { SmtpMailSender } from './smtp-mail.sender';

export const MAIL_TRANSPORTS = ['smtp', 'resend'] as const;
export type MailTransport = (typeof MAIL_TRANSPORTS)[number];

export interface MailEnv {
  MAIL_TRANSPORT?: string;
  MAIL_HOST?: string;
  MAIL_PORT?: string;
  MAIL_USER?: string;
  MAIL_PASS?: string;
  MAIL_FROM?: string;
  RESEND_API_KEY?: string;
}

/**
 * Normalizes `MAIL_TRANSPORT`; unset means `smtp` so existing environments keep
 * working. Returns null for an unknown value.
 */
export function parseMailTransport(value: string | undefined): MailTransport | null {
  const transport = (value?.trim().toLowerCase() || 'smtp') as MailTransport;
  return MAIL_TRANSPORTS.includes(transport) ? transport : null;
}

/** Builds the adapter that satisfies the `MAIL_SENDER` port for this environment. */
export function createMailSender(env: MailEnv): MailSender {
  const transport = parseMailTransport(env.MAIL_TRANSPORT);

  if (transport === 'resend') {
    return new ResendHttpMailSender({ apiKey: env.RESEND_API_KEY!, from: env.MAIL_FROM!.trim() });
  }

  if (transport === 'smtp') {
    return new SmtpMailSender({
      host: env.MAIL_HOST!,
      port: parseInt(env.MAIL_PORT!, 10),
      user: env.MAIL_USER!,
      pass: env.MAIL_PASS!,
      // Fall back to the authenticated user when no explicit envelope From is set.
      from: env.MAIL_FROM?.trim() || env.MAIL_USER!,
    });
  }

  throw new Error(`MAIL_TRANSPORT must be "smtp" or "resend", got "${env.MAIL_TRANSPORT}"`);
}
