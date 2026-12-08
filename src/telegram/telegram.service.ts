import { Injectable, Logger } from '@nestjs/common';
import { GuestsService } from '../admin/guests/guests.service';
import { RsvpStatus } from '../database/schema';
import { TelegramClient } from './telegram.client';
import { TelegramLinkService } from './telegram-link.service';
import { TelegramPhoneChatService } from './telegram-phone-chat.service';
import { normalizeTelegramPhone } from './telegram-phone.util';

export interface TelegramUpdate {
  update_id?: number;
  message?: {
    message_id?: number;
    text?: string;
    chat?: { id?: number | string };
    contact?: { phone_number?: string; user_id?: number };
    from?: { id?: number };
  };
  callback_query?: {
    id?: string;
    data?: string;
    from?: { id?: number };
    message?: { chat?: { id?: number | string } };
  };
}

/**
 * Inbound Telegram adapter. Handles guest RSVP callbacks, contact→phone
 * mapping for guests, and host OTP link redemption. Organizer command flows
 * can grow here later; this slice covers notify + link prerequisites.
 */
@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);

  constructor(
    private readonly telegramClient: TelegramClient,
    private readonly linkService: TelegramLinkService,
    private readonly phoneChats: TelegramPhoneChatService,
    private readonly guestsService: GuestsService,
  ) {}

  async handleUpdate(update: TelegramUpdate): Promise<void> {
    if (update.callback_query) {
      await this.handleCallback(update.callback_query);
      return;
    }

    const message = update.message;
    if (!message?.chat?.id) return;

    const chatId = String(message.chat.id);

    if (message.contact?.phone_number) {
      await this.phoneChats.upsertMapping({
        phone: message.contact.phone_number,
        chatId,
      });
      await this.telegramClient.sendText(
        chatId,
        'Teléfono vinculado. Ya puedes recibir invitaciones por Telegram.',
      );
      return;
    }

    const text = (message.text ?? '').trim();
    if (/^\d{6}$/.test(text)) {
      // Host OTP without contact cannot bind a phone — ask them to share it.
      await this.telegramClient.sendText(
        chatId,
        'Para vincular tu cuenta, comparte tu contacto (botón de adjuntar contacto) e incluye el código en el mismo flujo, o envía: <código> <teléfono>.',
      );
      return;
    }

    const otpWithPhone = text.match(/^(\d{6})\s+(\+?\d{8,15})$/);
    if (otpWithPhone) {
      const [, code, phone] = otpWithPhone;
      const linked = await this.linkService.verifyAndLink(
        code,
        normalizeTelegramPhone(phone),
        chatId,
      );
      await this.telegramClient.sendText(
        chatId,
        linked
          ? 'Cuenta vinculada a Telegram. Listo.'
          : 'Código inválido o expirado. Solicita uno nuevo desde el dashboard.',
      );
      return;
    }

    // /start and any other free text — guide the user to share contact so we
    // can map phone → chat_id for invitation delivery.
    if (text === '/start' || text.startsWith('/start ') || text.length > 0) {
      await this.telegramClient.sendText(
        chatId,
        'Hola, soy el bot de Invitae.\n\n' +
          'Para recibir invitaciones, comparte tu contacto con el bot ' +
          '(clip → Contacto → Mi número).\n\n' +
          'Si eres organizador y ya pediste el código desde el dashboard, ' +
          'envía: <código> <tu teléfono>.',
      );
    }
  }

  private async handleCallback(
    query: NonNullable<TelegramUpdate['callback_query']>,
  ): Promise<void> {
    const data = query.data ?? '';
    const chatId = query.message?.chat?.id
      ? String(query.message.chat.id)
      : query.from?.id
        ? String(query.from.id)
        : null;

    const yes = data.match(/^guest_rsvp_yes:(.+)$/);
    const no = data.match(/^guest_rsvp_no:(.+)$/);
    const guestId = yes?.[1] ?? no?.[1];
    if (!guestId || !chatId) return;

    try {
      const guest = await this.guestsService.findByIdUnscoped(guestId);
      if (!guest) {
        await this.telegramClient.sendText(
          chatId,
          'Esta invitacion ya no esta disponible.',
        );
        return;
      }

      const status = yes ? RsvpStatus.ACCEPTED : RsvpStatus.DECLINED;
      await this.guestsService.update(guest.eventId, guest.id, {
        rsvpStatus: status,
      });
      await this.telegramClient.sendText(
        chatId,
        status === RsvpStatus.ACCEPTED
          ? 'Gracias, confirmamos tu asistencia.'
          : 'Gracias por avisarnos, lamentamos que no puedas asistir.',
      );
    } catch (err) {
      this.logger.error(
        `Telegram RSVP failed for guest ${guestId}: ${(err as Error).message}`,
      );
    }
  }
}
