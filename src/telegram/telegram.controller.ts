import { Body, Controller, HttpCode, HttpStatus, Post } from '@nestjs/common';
import { Auth } from '../auth/decorators/authenticated.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { AuthUser } from '../auth/interfaces/auth-user.interface';
import { TelegramLinkService } from './telegram-link.service';
import { TelegramService, TelegramUpdate } from './telegram.service';

@Controller('telegram')
export class TelegramController {
  constructor(
    private readonly telegramService: TelegramService,
    private readonly telegramLinkService: TelegramLinkService,
  ) {}

  @Post('webhook')
  @HttpCode(HttpStatus.OK)
  async receive(@Body() update: TelegramUpdate): Promise<{ status: string }> {
    await this.telegramService.handleUpdate(update);
    return { status: 'ok' };
  }

  @Post('link/start')
  @Auth('user')
  startLink(
    @CurrentUser() user: AuthUser,
  ): Promise<{ delivered: true; email: string }> {
    return this.telegramLinkService.startLink(user.id, user.email);
  }
}
