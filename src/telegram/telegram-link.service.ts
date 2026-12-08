import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { randomInt } from 'crypto';
import { MailService } from '../mail/mail.service';
import { RedisService } from '../redis/redis.service';
import { TelegramPhoneChatService } from './telegram-phone-chat.service';

const OTP_TTL_SECONDS = 300;
const OTP_TTL_MINUTES = OTP_TTL_SECONDS / 60;
const OTP_MIN = 100000;
const OTP_MAX = 1000000;

/**
 * Host Telegram linking: email an OTP, then bind phone→chat_id when the host
 * sends the code (and their contact) to the bot. Mirrors WhatsappLinkService.
 */
@Injectable()
export class TelegramLinkService {
  private readonly logger = new Logger(TelegramLinkService.name);

  constructor(
    private readonly redisService: RedisService,
    private readonly mailService: MailService,
    private readonly phoneChats: TelegramPhoneChatService,
  ) {}

  async startLink(
    userId: string,
    email: string,
  ): Promise<{ delivered: true; email: string }> {
    const code = String(randomInt(OTP_MIN, OTP_MAX));
    await this.redisService.set(this.otpKey(code), userId, OTP_TTL_SECONDS);

    // Reuse the OTP email template copy; channel name in the subject is WA-
    // branded today — acceptable until a dedicated Telegram template lands.
    const sent = await this.mailService.sendWhatsappOtp(email, {
      code,
      ttlMinutes: OTP_TTL_MINUTES,
    });

    if (!sent.ok) {
      await this.redisService.del(this.otpKey(code));
      this.logger.error(`Failed to email Telegram OTP to ${email}: ${sent.error}`);
      throw new ServiceUnavailableException(
        'No pudimos enviar el código por correo.',
      );
    }

    this.logger.log(`Telegram OTP emailed to ${email} for user ${userId}`);
    return { delivered: true, email };
  }

  /**
   * Redeems an emailed OTP from a Telegram chat that also supplied a phone
   * (via shared contact). Stores phone→chat_id (+ userId) for later sends.
   */
  async verifyAndLink(
    code: string,
    phoneNumber: string,
    chatId: string,
  ): Promise<boolean> {
    const userId = await this.redisService.get(this.otpKey(code));
    if (!userId) {
      return false;
    }

    await this.phoneChats.upsertMapping({
      phone: phoneNumber,
      chatId,
      userId,
    });
    await this.redisService.del(this.otpKey(code));
    return true;
  }

  private otpKey(code: string): string {
    return `tg:link:otp:${code}`;
  }
}
