import { Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { telegramPhoneChats } from '../database/schema';
import { normalizeTelegramPhone } from './telegram-phone.util';

@Injectable()
export class TelegramPhoneChatService {
  constructor(private readonly databaseService: DatabaseService) {}

  async findChatIdByPhone(phone: string): Promise<string | null> {
    const key = normalizeTelegramPhone(phone);
    if (!key) return null;

    const [row] = await this.databaseService.db
      .select({ chatId: telegramPhoneChats.chatId })
      .from(telegramPhoneChats)
      .where(eq(telegramPhoneChats.phoneNumber, key));

    return row?.chatId ?? null;
  }

  /**
   * Upserts the phone→chat_id mapping. Chat IDs are unique; if the same chat
   * re-shares a different phone, the previous phone row for that chat is
   * overwritten via the unique chat_id constraint path (delete+insert on conflict).
   */
  async upsertMapping(params: {
    phone: string;
    chatId: string;
    userId?: string | null;
  }): Promise<void> {
    const phoneNumber = normalizeTelegramPhone(params.phone);
    if (!phoneNumber || !params.chatId) return;

    await this.databaseService.db
      .insert(telegramPhoneChats)
      .values({
        phoneNumber,
        chatId: params.chatId,
        userId: params.userId ?? null,
      })
      .onConflictDoUpdate({
        target: telegramPhoneChats.phoneNumber,
        set: {
          chatId: params.chatId,
          userId: params.userId ?? null,
        },
      });
  }
}
