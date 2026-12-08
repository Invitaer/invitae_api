import { BotType } from '../database/schema';
import { SendOutcome } from './send-outcome';

export interface InviteButton {
  id: string;
  title: string;
}

export interface SendInviteParams {
  phone: string;
  body: string;
  buttons: InviteButton[];
  guestName: string;
  inviterName: string;
  guestId: string;
  /** Public invitation page URL — Telegram uses it for the "Ver invitación" button. */
  invitationUrl?: string;
  /** Hero / cover image URL for a visual preview (Telegram sendPhoto). */
  previewImageUrl?: string;
}

/**
 * Outbound invitation sender for one messaging channel. Notifications and
 * host-bot replies depend on this port — never on a concrete WhatsApp or
 * Telegram client — so BotType can switch strategies without rewriting
 * dispatch.
 */
export interface MessagingSender {
  readonly channel: BotType;
  sendInvite(params: SendInviteParams): Promise<SendOutcome>;
}
