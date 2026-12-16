jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail: jest.fn() })),
}));

import { createMailSender } from './mail-sender.factory';
import { ResendHttpMailSender } from './resend-http-mail.sender';
import { SmtpMailSender } from './smtp-mail.sender';

const SMTP_ENV = {
  MAIL_HOST: 'localhost',
  MAIL_PORT: '1025',
  MAIL_USER: 'user',
  MAIL_PASS: 'pass',
};

describe('createMailSender', () => {
  it('keeps the SMTP adapter when MAIL_TRANSPORT is unset', () => {
    expect(createMailSender(SMTP_ENV)).toBeInstanceOf(SmtpMailSender);
  });

  it('uses the SMTP adapter for MAIL_TRANSPORT=smtp', () => {
    expect(createMailSender({ ...SMTP_ENV, MAIL_TRANSPORT: 'smtp' })).toBeInstanceOf(SmtpMailSender);
  });

  it('uses the Resend HTTP adapter for MAIL_TRANSPORT=resend, case-insensitive', () => {
    const sender = createMailSender({
      MAIL_TRANSPORT: ' Resend ',
      RESEND_API_KEY: 're_key',
      MAIL_FROM: 'Invitae <no-reply@invitae.test>',
    });

    expect(sender).toBeInstanceOf(ResendHttpMailSender);
  });

  it('rejects an unknown MAIL_TRANSPORT', () => {
    expect(() => createMailSender({ ...SMTP_ENV, MAIL_TRANSPORT: 'ses' })).toThrow(
      /MAIL_TRANSPORT/,
    );
  });
});
