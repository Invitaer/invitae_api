import { secrets } from '../config/secrets';
import { DEFAULT_INVITE_MESSAGE } from '../whatsapp/guest-invite-template.const';

const DEFAULT_INVITATION_BASE = 'http://localhost:8095';

/**
 * Public invitation page for one guest — same shape as user_dashboard
 * `buildInvitationUrl`: `{base}/{slug}?uuid_guess={guestId}`.
 */
export function buildGuestInvitationUrl(slug: string, guestId: string): string {
  const base = (secrets.INVITATION_URL || DEFAULT_INVITATION_BASE).replace(/\/$/, '');
  return `${base}/${slug}?uuid_guess=${guestId}`;
}

/**
 * Free-form invite body. The invitation URL is NOT embedded when
 * `includeUrlLine` is false — Telegram puts it on a "Ver invitación" button
 * instead; WhatsApp keeps the URL line in the text.
 */
export function buildGuestInviteBody(params: {
  guestName: string;
  inviterName: string;
  slug: string;
  guestId: string;
  includeUrlLine?: boolean;
}): string {
  const lines = [
    `Hola ${params.guestName}, ${params.inviterName} te ha invitado a su evento.`,
    '',
    DEFAULT_INVITE_MESSAGE,
    '',
  ];

  if (params.includeUrlLine !== false) {
    const url = buildGuestInvitationUrl(params.slug, params.guestId);
    lines.push(`Ver invitación: ${url}`, '');
  }

  lines.push('¿Te gustaría confirmar tu asistencia?');
  return lines.join('\n');
}

/**
 * Best-effort cover image from stored invitation JSON (Redis). Prefers the
 * hero section background, then assets.heroImage.
 */
export function extractInvitePreviewImage(
  invitationJson: string | null | undefined,
): string | undefined {
  if (!invitationJson) return undefined;
  try {
    const invitation = JSON.parse(invitationJson) as {
      assets?: { heroImage?: string | null };
      sections?: Array<{ type?: string; data?: { backgroundImage?: string } }>;
    };
    const hero = invitation.sections?.find((section) => section.type === 'hero');
    const fromHero = hero?.data?.backgroundImage?.trim();
    if (fromHero) return fromHero;
    const fromAssets = invitation.assets?.heroImage?.trim();
    return fromAssets || undefined;
  } catch {
    return undefined;
  }
}

/**
 * Telegram inline URL buttons only accept public https URLs — localhost /
 * plain http are rejected with 400 "Wrong HTTP URL".
 */
export function canUseTelegramUrlButton(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '::1' ||
      host.endsWith('.local')
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}
