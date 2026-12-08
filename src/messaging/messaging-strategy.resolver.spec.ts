jest.mock('../config/secrets', () => ({
  secrets: {
    DATABASE_URL: 'postgres://test:test@localhost:5432/test',
    JWT_SECRET: 'test-secret',
  },
}));
jest.mock('../database/database.service');

import { NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { DatabaseService } from '../database/database.service';
import { BotType } from '../database/schema';
import { MessagingStrategyResolver } from './messaging-strategy.resolver';
import { TelegramMessagingStrategy } from './telegram-messaging.strategy';
import { WhatsappMessagingStrategy } from './whatsapp-messaging.strategy';

describe('MessagingStrategyResolver', () => {
  let resolver: MessagingStrategyResolver;
  let dbSelectQueue: unknown[][];
  const whatsapp = { channel: BotType.WHATSAPP } as WhatsappMessagingStrategy;
  const telegram = { channel: BotType.TELEGRAM } as TelegramMessagingStrategy;

  beforeEach(async () => {
    dbSelectQueue = [];
    let callIndex = 0;
    const select = jest.fn().mockImplementation(() => {
      const rows = dbSelectQueue[callIndex] ?? [];
      callIndex += 1;
      const where = jest.fn().mockResolvedValue(rows);
      const innerJoin = jest.fn().mockReturnValue({ where });
      const from = jest.fn().mockReturnValue({ innerJoin, where });
      return { from };
    });

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        MessagingStrategyResolver,
        { provide: DatabaseService, useValue: { db: { select } } },
        { provide: WhatsappMessagingStrategy, useValue: whatsapp },
        { provide: TelegramMessagingStrategy, useValue: telegram },
      ],
    }).compile();

    resolver = module.get(MessagingStrategyResolver);
  });

  it('forBotType returns WhatsApp strategy only for whatsapp', () => {
    expect(resolver.forBotType(BotType.WHATSAPP)).toBe(whatsapp);
    expect(resolver.forBotType(BotType.TELEGRAM)).toBe(telegram);
  });

  it('forEventOwner selects WhatsApp when the owner botType is whatsapp', async () => {
    dbSelectQueue = [[{ botType: BotType.WHATSAPP }]];
    const sender = await resolver.forEventOwner('event-1');
    expect(sender).toBe(whatsapp);
  });

  it('forEventOwner selects Telegram when the owner botType is telegram', async () => {
    dbSelectQueue = [[{ botType: BotType.TELEGRAM }]];
    const sender = await resolver.forEventOwner('event-1');
    expect(sender).toBe(telegram);
  });

  it('forEventOwner throws when the event is missing', async () => {
    dbSelectQueue = [[]];
    await expect(resolver.forEventOwner('missing')).rejects.toThrow(NotFoundException);
  });
});
