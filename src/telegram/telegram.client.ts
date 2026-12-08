import { Injectable, Logger } from '@nestjs/common';
import { secrets } from '../config/secrets';
import { canUseTelegramUrlButton } from '../messaging/invitation-url';
import { SendFailureReason, SendOutcome } from '../messaging/send-outcome';

interface TelegramCallbackButton {
  id: string;
  title: string;
}

export interface TelegramGuestInvitePayload {
  chatId: string;
  /** Caption / message text (no need to embed the invitation URL). */
  text: string;
  invitationUrl: string;
  /** Public image URL Telegram can fetch for a page-style preview. */
  previewImageUrl?: string;
  rsvpButtons: TelegramCallbackButton[];
}

/**
 * Thin outbound sender for the Telegram Bot API. Recipients are chat_ids —
 * phone resolution lives in TelegramPhoneChatService / the messaging strategy.
 */
@Injectable()
export class TelegramClient {
  private readonly logger = new Logger(TelegramClient.name);

  async sendText(chatId: string, body: string): Promise<SendOutcome> {
    return this.post('sendMessage', {
      chat_id: chatId,
      text: body,
    });
  }

  /**
   * Guest invitation: optional hero photo as preview, then an inline keyboard
   * with "Ver invitación" (URL) above the RSVP callback buttons.
   */
  async sendGuestInvite(payload: TelegramGuestInvitePayload): Promise<SendOutcome> {
    const urlButtonOk = canUseTelegramUrlButton(payload.invitationUrl);
    const text = urlButtonOk
      ? payload.text
      : appendInvitationLink(payload.text, payload.invitationUrl);

    const keyboardRows: Array<Array<Record<string, string>>> = [];
    if (urlButtonOk) {
      keyboardRows.push([{ text: 'Ver invitación', url: payload.invitationUrl }]);
    }
    keyboardRows.push(
      payload.rsvpButtons.map((button) => ({
        text: button.title,
        callback_data: button.id,
      })),
    );

    const replyMarkup = { inline_keyboard: keyboardRows };

    if (payload.previewImageUrl) {
      const photoOutcome = await this.post('sendPhoto', {
        chat_id: payload.chatId,
        photo: payload.previewImageUrl,
        caption: truncateCaption(text),
        reply_markup: replyMarkup,
      });
      if (photoOutcome.ok) return photoOutcome;
      this.logger.warn(
        'sendPhoto failed — falling back to sendMessage with link preview',
      );
    }

    return this.post('sendMessage', {
      chat_id: payload.chatId,
      text,
      ...(urlButtonOk
        ? {
            link_preview_options: {
              url: payload.invitationUrl,
              prefer_large_media: true,
              show_above_text: true,
            },
          }
        : {}),
      reply_markup: replyMarkup,
    });
  }

  /** @deprecated Prefer sendGuestInvite — kept for any remaining call sites. */
  async sendInviteButtons(
    chatId: string,
    bodyText: string,
    buttons: TelegramCallbackButton[],
  ): Promise<SendOutcome> {
    return this.post('sendMessage', {
      chat_id: chatId,
      text: bodyText,
      reply_markup: {
        inline_keyboard: [
          buttons.map((button) => ({
            text: button.title,
            callback_data: button.id,
          })),
        ],
      },
    });
  }

  private async post(
    method: string,
    payload: Record<string, unknown>,
  ): Promise<SendOutcome> {
    const token = secrets.TELEGRAM_BOT_TOKEN;
    if (!token || token.trim() === '') {
      this.logger.error('TELEGRAM_BOT_TOKEN is missing — cannot send');
      return { ok: false, reason: SendFailureReason.TRANSPORT };
    }

    const url = `https://api.telegram.org/bot${token}/${method}`;

    try {
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const body = (await response.json().catch(() => null)) as {
        ok?: boolean;
        result?: { message_id?: number };
        description?: string;
      } | null;

      if (!response.ok || !body?.ok) {
        this.logger.error(
          `Telegram API rejected ${method}: HTTP ${response.status} — ${
            body?.description ?? 'unknown'
          }`,
        );
        return { ok: false, reason: SendFailureReason.UNKNOWN };
      }

      return {
        ok: true,
        messageId: body.result?.message_id?.toString(),
      };
    } catch (err) {
      this.logger.error(
        `Failed Telegram ${method}: ${(err as Error).message}`,
      );
      return { ok: false, reason: SendFailureReason.TRANSPORT };
    }
  }
}

/** Telegram caption hard limit is 1024 characters. */
function truncateCaption(text: string): string {
  if (text.length <= 1024) return text;
  return `${text.slice(0, 1021)}...`;
}

function appendInvitationLink(text: string, invitationUrl: string): string {
  if (text.includes(invitationUrl)) return text;
  return `${text}\n\nVer invitación: ${invitationUrl}`;
}
