jest.mock('../config/secrets', () => ({
  secrets: {
    DATABASE_URL: 'postgres://test:test@localhost:5432/test',
    JWT_SECRET: 'test-secret',
  },
}));

import { Test, TestingModule } from '@nestjs/testing';
import { BotType } from '../database/schema';
import {
  DEFAULT_INVITE_MESSAGE,
  GUEST_INVITE_TEMPLATE_LANG,
  GUEST_INVITE_TEMPLATE_NAME,
} from '../whatsapp/guest-invite-template.const';
import { SendFailureReason, WhatsappClient } from '../whatsapp/whatsapp.client';
import { WhatsappMessagingStrategy } from './whatsapp-messaging.strategy';

describe('WhatsappMessagingStrategy', () => {
  let strategy: WhatsappMessagingStrategy;
  let whatsappClientMock: {
    sendWithResult: jest.Mock;
    sendTemplateWithResult: jest.Mock;
  };

  const params = {
    phone: '541100000001',
    body: 'Hola Alice',
    buttons: [
      { id: 'guest_rsvp_yes:g1', title: 'Asistiré' },
      { id: 'guest_rsvp_no:g1', title: 'No podré asistir' },
    ],
    guestName: 'Alice',
    inviterName: 'Carlos',
    guestId: 'g1',
  };

  beforeEach(async () => {
    whatsappClientMock = {
      sendWithResult: jest.fn(),
      sendTemplateWithResult: jest
        .fn()
        .mockResolvedValue({ ok: false, reason: SendFailureReason.UNKNOWN }),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        WhatsappMessagingStrategy,
        { provide: WhatsappClient, useValue: whatsappClientMock },
      ],
    }).compile();

    strategy = module.get(WhatsappMessagingStrategy);
  });

  it('exposes whatsapp channel', () => {
    expect(strategy.channel).toBe(BotType.WHATSAPP);
  });

  it('returns free-form success without calling the template', async () => {
    whatsappClientMock.sendWithResult.mockResolvedValue({ ok: true, messageId: 'wamid.1' });

    const outcome = await strategy.sendInvite(params);

    expect(outcome).toEqual({ ok: true, messageId: 'wamid.1' });
    expect(whatsappClientMock.sendTemplateWithResult).not.toHaveBeenCalled();
  });

  it('falls back to the approved template only on WINDOW_CLOSED', async () => {
    whatsappClientMock.sendWithResult.mockResolvedValue({
      ok: false,
      reason: SendFailureReason.WINDOW_CLOSED,
      graphCode: 131047,
    });
    whatsappClientMock.sendTemplateWithResult.mockResolvedValue({
      ok: true,
      messageId: 'wamid.tpl',
    });

    const outcome = await strategy.sendInvite(params);

    expect(outcome).toEqual({ ok: true, messageId: 'wamid.tpl' });
    expect(whatsappClientMock.sendTemplateWithResult).toHaveBeenCalledWith(
      params.phone,
      GUEST_INVITE_TEMPLATE_NAME,
      GUEST_INVITE_TEMPLATE_LANG,
      [params.guestName, params.inviterName, DEFAULT_INVITE_MESSAGE],
      [`guest_rsvp_yes:${params.guestId}`, `guest_rsvp_no:${params.guestId}`],
    );
  });

  it('does not template-fallback on MARKETING_THROTTLED', async () => {
    whatsappClientMock.sendWithResult.mockResolvedValue({
      ok: false,
      reason: SendFailureReason.MARKETING_THROTTLED,
      graphCode: 131049,
    });

    const outcome = await strategy.sendInvite(params);

    expect(outcome).toMatchObject({
      ok: false,
      reason: SendFailureReason.MARKETING_THROTTLED,
    });
    expect(whatsappClientMock.sendTemplateWithResult).not.toHaveBeenCalled();
  });
});
