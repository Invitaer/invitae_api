import { Module } from '@nestjs/common';
import { secrets } from '../config/secrets';
import { MAIL_SENDER } from './mail-sender.port';
import { createMailSender } from './mail-sender.factory';
import { MailService } from './mail.service';

/**
 * Exposes the transactional-email sender. Import this module (and inject
 * `MailService`) wherever an email must be sent — currently the auth flow
 * (account confirmation) and the WhatsApp number verification (OTP) flow.
 *
 * This is the composition root for mail: the ONLY place that reads `MAIL_*`
 * secrets and decides which adapter satisfies the `MAIL_SENDER` port:
 * `MAIL_TRANSPORT=smtp` (default, any SMTP provider) or `MAIL_TRANSPORT=resend`
 * (Resend HTTPS API, for hosts that block outbound SMTP). Nothing else changes.
 */
@Module({
  providers: [
    {
      provide: MAIL_SENDER,
      useFactory: () => createMailSender(secrets),
    },
    MailService,
  ],
  exports: [MailService],
})
export class MailModule {}
