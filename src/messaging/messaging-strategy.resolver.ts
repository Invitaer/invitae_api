import { Injectable, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { DatabaseService } from '../database/database.service';
import { BotType, events, users } from '../database/schema';
import { MessagingSender } from './messaging-sender.port';
import { TelegramMessagingStrategy } from './telegram-messaging.strategy';
import { WhatsappMessagingStrategy } from './whatsapp-messaging.strategy';

/**
 * Picks the MessagingSender for an organizer's BotType. Non-whatsapp values
 * (including the telegram default) resolve to the Telegram strategy.
 */
@Injectable()
export class MessagingStrategyResolver {
  constructor(
    private readonly databaseService: DatabaseService,
    private readonly whatsapp: WhatsappMessagingStrategy,
    private readonly telegram: TelegramMessagingStrategy,
  ) {}

  forBotType(botType: BotType): MessagingSender {
    return botType === BotType.WHATSAPP ? this.whatsapp : this.telegram;
  }

  /**
   * Resolves the event owner's botType and returns the matching strategy.
   * Guest notifications and host-channel choices both go through here.
   */
  async forEventOwner(eventId: string): Promise<MessagingSender> {
    const [row] = await this.databaseService.db
      .select({ botType: users.botType })
      .from(events)
      .innerJoin(users, eq(events.userId, users.id))
      .where(eq(events.id, eventId));

    if (!row) {
      throw new NotFoundException(`Event ${eventId} not found`);
    }

    return this.forBotType(row.botType ?? BotType.TELEGRAM);
  }
}
