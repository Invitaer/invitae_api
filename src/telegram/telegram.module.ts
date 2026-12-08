import { Module } from '@nestjs/common';
import { GuestsModule } from '../admin/guests/guests.module';
import { DatabaseModule } from '../database/database.module';
import { MailModule } from '../mail/mail.module';
import { RedisModule } from '../redis/redis.module';
import { TelegramController } from './telegram.controller';
import { TelegramLinkService } from './telegram-link.service';
import { TelegramPhoneChatService } from './telegram-phone-chat.service';
import { TelegramClient } from './telegram.client';
import { TelegramService } from './telegram.service';

/**
 * Telegram channel module. Exports the outbound client and phone↔chat
 * mapping so MessagingModule can build the Telegram strategy without
 * importing the inbound webhook stack in a cycle.
 */
@Module({
  imports: [DatabaseModule, RedisModule, MailModule, GuestsModule],
  controllers: [TelegramController],
  providers: [
    TelegramClient,
    TelegramPhoneChatService,
    TelegramLinkService,
    TelegramService,
  ],
  exports: [TelegramClient, TelegramPhoneChatService],
})
export class TelegramModule {}
