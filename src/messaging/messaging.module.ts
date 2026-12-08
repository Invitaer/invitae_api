import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { TelegramModule } from '../telegram/telegram.module';
import { WhatsappSenderModule } from '../whatsapp/whatsapp-sender.module';
import { MessagingStrategyResolver } from './messaging-strategy.resolver';
import { TelegramMessagingStrategy } from './telegram-messaging.strategy';
import { WhatsappMessagingStrategy } from './whatsapp-messaging.strategy';

/**
 * Strategy switch for outbound invitations. Imports the WhatsApp sender leaf
 * and the Telegram module (which owns TelegramClient + phone↔chat mapping)
 * so NotificationsModule never depends on a concrete channel client.
 */
@Module({
  imports: [DatabaseModule, WhatsappSenderModule, TelegramModule],
  providers: [
    WhatsappMessagingStrategy,
    TelegramMessagingStrategy,
    MessagingStrategyResolver,
  ],
  exports: [MessagingStrategyResolver],
})
export class MessagingModule {}
