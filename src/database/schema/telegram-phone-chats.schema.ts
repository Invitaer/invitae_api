import { pgTable, timestamp, uuid, varchar } from 'drizzle-orm/pg-core';

/**
 * Telegram Bot API cannot message a phone number directly. Guests (and hosts)
 * are still identified by phone in the product; this table stores the chat_id
 * Telegram assigned once that phone interacted with the bot (contact share or
 * host link flow).
 */
export const telegramPhoneChats = pgTable('telegram_phone_chats', {
  id: uuid('id').defaultRandom().primaryKey(),
  phoneNumber: varchar('phone_number', { length: 32 }).notNull().unique(),
  chatId: varchar('chat_id', { length: 64 }).notNull().unique(),
  userId: uuid('user_id'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export type TelegramPhoneChat = typeof telegramPhoneChats.$inferSelect;
export type NewTelegramPhoneChat = typeof telegramPhoneChats.$inferInsert;
