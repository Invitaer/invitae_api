import { MailResult, MailSender } from './mail-sender.port';
import { RenderedEmail } from './mail.templates';

const RESEND_EMAILS_URL = 'https://api.resend.com/emails';
const REQUEST_TIMEOUT_MS = 10_000;

/** Everything the Resend HTTP adapter needs, passed in rather than read from `secrets`. */
export interface ResendHttpMailConfig {
  /** Resend API key (`re_...`). */
  apiKey: string;
  /** Envelope "From" applied to every message, e.g. `Invitae <no-reply@domain>`. */
  from: string;
  /** Injectable for tests; defaults to the global `fetch`. */
  fetch?: typeof fetch;
}

/**
 * Resend adapter for the {@link MailSender} port over its HTTPS API. Used where
 * outbound SMTP is blocked (e.g. Railway below the Pro plan). Like the SMTP
 * adapter it never throws and leaves logging to `MailService`.
 */
export class ResendHttpMailSender implements MailSender {
  private readonly fetch: typeof fetch;

  constructor(private readonly config: ResendHttpMailConfig) {
    this.fetch = config.fetch ?? globalThis.fetch;
  }

  async send(to: string, email: RenderedEmail): Promise<MailResult> {
    try {
      const res = await this.fetch(RESEND_EMAILS_URL, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.config.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: this.config.from,
          to: [to],
          subject: email.subject,
          html: email.html,
          text: email.text,
        }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      });

      const body = (await res.json().catch(() => null)) as { id?: string; message?: string } | null;

      if (!res.ok) {
        const detail = body?.message ? `: ${body.message}` : '';
        return { ok: false, error: `Resend ${res.status}${detail}` };
      }

      return { ok: true, messageId: body?.id };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  }
}
