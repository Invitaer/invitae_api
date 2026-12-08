import { Injectable } from '@nestjs/common';
import { BotType } from '../database/schema';
import { TelegramClient } from '../telegram/telegram.client';
import { TelegramPhoneChatService } from '../telegram/telegram-phone-chat.service';
import { normalizeTelegramPhone } from '../telegram/telegram-phone.util';
import { MessagingSender, SendInviteParams } from './messaging-sender.port';
import { SendFailureReason, SendOutcome } from './send-outcome';

const MIN_PHONE_DIGITS = 8;
const MAX_PHONE_DIGITS = 15;

/**
 * Telegram strategy: guests stay identified by phone; delivery uses the
 * chat_id mapped in telegram_phone_chats. Without a mapping, return
 * NOT_LINKED so the operator knows the guest must start the bot first.
 *
 * Message layout: optional hero preview photo, then inline keyboard with
 * "Ver invitación" (URL) above the RSVP callback buttons.
 */
@Injectable()
export class TelegramMessagingStrategy implements MessagingSender {
  readonly channel = BotType.TELEGRAM;

  constructor(
    private readonly telegramClient: TelegramClient,
    private readonly phoneChats: TelegramPhoneChatService,
  ) {}

  async sendInvite(params: SendInviteParams): Promise<SendOutcome> {
    const digits = normalizeTelegramPhone(params.phone);
    if (digits.length < MIN_PHONE_DIGITS || digits.length > MAX_PHONE_DIGITS) {
      return { ok: false, reason: SendFailureReason.INVALID_PHONE };
    }

    const chatId = await this.phoneChats.findChatIdByPhone(params.phone);
    if (!chatId) {
      return { ok: false, reason: SendFailureReason.NOT_LINKED };
    }

    if (!params.invitationUrl) {
      return { ok: false, reason: SendFailureReason.UNKNOWN };
    }

    return this.telegramClient.sendGuestInvite({
      chatId,
      text: params.body,
      invitationUrl: params.invitationUrl,
      previewImageUrl: params.previewImageUrl,
      rsvpButtons: params.buttons,
    });
  }
}
