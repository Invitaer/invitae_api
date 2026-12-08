import { Injectable } from '@nestjs/common';
import { BotType } from '../database/schema';
import {
  DEFAULT_INVITE_MESSAGE,
  GUEST_INVITE_TEMPLATE_LANG,
  GUEST_INVITE_TEMPLATE_NAME,
} from '../whatsapp/guest-invite-template.const';
import { WhatsappClient } from '../whatsapp/whatsapp.client';
import { MessagingSender, SendInviteParams } from './messaging-sender.port';
import { SendFailureReason, SendOutcome } from './send-outcome';

/**
 * WhatsApp Cloud API strategy: free-form interactive buttons first, approved
 * marketing template only when Graph reports the 24h window is closed.
 */
@Injectable()
export class WhatsappMessagingStrategy implements MessagingSender {
  readonly channel = BotType.WHATSAPP;

  constructor(private readonly whatsappClient: WhatsappClient) {}

  async sendInvite(params: SendInviteParams): Promise<SendOutcome> {
    const body =
      params.invitationUrl && !params.body.includes(params.invitationUrl)
        ? `${params.body}\n\nVer invitación: ${params.invitationUrl}`
        : params.body;

    const freeForm = await this.whatsappClient.sendWithResult(
      params.phone,
      body,
      params.buttons,
    );

    if (freeForm.ok || freeForm.reason !== SendFailureReason.WINDOW_CLOSED) {
      return freeForm;
    }

    return this.whatsappClient.sendTemplateWithResult(
      params.phone,
      GUEST_INVITE_TEMPLATE_NAME,
      GUEST_INVITE_TEMPLATE_LANG,
      [params.guestName, params.inviterName, DEFAULT_INVITE_MESSAGE],
      [`guest_rsvp_yes:${params.guestId}`, `guest_rsvp_no:${params.guestId}`],
    );
  }
}
