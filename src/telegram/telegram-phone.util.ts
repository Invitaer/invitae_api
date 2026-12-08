/**
 * Normalize a guest/host phone to digits-only for telegram_phone_chats keys.
 * Keeps the same digit-stripping idea as WhatsApp recipients without importing
 * WhatsApp-specific MX/AR wa_id rewriting.
 */
export function normalizeTelegramPhone(phone: string): string {
  return (phone ?? '').replace(/\D/g, '');
}
