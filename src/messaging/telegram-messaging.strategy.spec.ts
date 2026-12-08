jest.mock('../config/secrets', () => ({
  secrets: {
    DATABASE_URL: 'postgres://test:test@localhost:5432/test',
    JWT_SECRET: 'test-secret',
    TELEGRAM_BOT_TOKEN: 'tg-token',
  },
}));

import { Test, TestingModule } from '@nestjs/testing';
import { BotType } from '../database/schema';
import { TelegramClient } from '../telegram/telegram.client';
import { TelegramPhoneChatService } from '../telegram/telegram-phone-chat.service';
import { SendFailureReason } from './send-outcome';
import { TelegramMessagingStrategy } from './telegram-messaging.strategy';

describe('TelegramMessagingStrategy', () => {
  let strategy: TelegramMessagingStrategy;
  let phoneChats: { findChatIdByPhone: jest.Mock };
  let telegramClient: { sendGuestInvite: jest.Mock };

  const params = {
    phone: '541100000001',
    body: 'Hola',
    buttons: [
      { id: 'guest_rsvp_yes:g1', title: 'Asistiré' },
      { id: 'guest_rsvp_no:g1', title: 'No podré asistir' },
    ],
    guestName: 'Alice',
    inviterName: 'Carlos',
    guestId: 'g1',
    invitationUrl: 'http://localhost:8095/boda?uuid_guess=g1',
    previewImageUrl: 'https://example.com/hero.jpg',
  };

  beforeEach(async () => {
    phoneChats = { findChatIdByPhone: jest.fn() };
    telegramClient = { sendGuestInvite: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        TelegramMessagingStrategy,
        { provide: TelegramPhoneChatService, useValue: phoneChats },
        { provide: TelegramClient, useValue: telegramClient },
      ],
    }).compile();

    strategy = module.get(TelegramMessagingStrategy);
  });

  it('exposes telegram channel', () => {
    expect(strategy.channel).toBe(BotType.TELEGRAM);
  });

  it('returns INVALID_PHONE for short numbers', async () => {
    const outcome = await strategy.sendInvite({ ...params, phone: '123' });
    expect(outcome).toEqual({ ok: false, reason: SendFailureReason.INVALID_PHONE });
    expect(phoneChats.findChatIdByPhone).not.toHaveBeenCalled();
  });

  it('returns NOT_LINKED when phone has no chat mapping', async () => {
    phoneChats.findChatIdByPhone.mockResolvedValue(null);
    const outcome = await strategy.sendInvite(params);
    expect(outcome).toEqual({ ok: false, reason: SendFailureReason.NOT_LINKED });
    expect(telegramClient.sendGuestInvite).not.toHaveBeenCalled();
  });

  it('sends guest invite with preview image and RSVP buttons', async () => {
    phoneChats.findChatIdByPhone.mockResolvedValue('42');
    telegramClient.sendGuestInvite.mockResolvedValue({ ok: true, messageId: '9' });

    const outcome = await strategy.sendInvite(params);

    expect(telegramClient.sendGuestInvite).toHaveBeenCalledWith({
      chatId: '42',
      text: params.body,
      invitationUrl: params.invitationUrl,
      previewImageUrl: params.previewImageUrl,
      rsvpButtons: params.buttons,
    });
    expect(outcome).toEqual({ ok: true, messageId: '9' });
  });
});
