jest.mock('../config/secrets', () => ({
  secrets: {
    INVITATION_URL: 'https://invite.example.com/',
  },
}));

import { DEFAULT_INVITE_MESSAGE } from '../whatsapp/guest-invite-template.const';
import {
  buildGuestInvitationUrl,
  buildGuestInviteBody,
  canUseTelegramUrlButton,
  extractInvitePreviewImage,
} from './invitation-url';

describe('invitation-url', () => {
  it('builds the guest invitation URL without a trailing slash on the base', () => {
    expect(buildGuestInvitationUrl('boda-susan', 'guest-1')).toBe(
      'https://invite.example.com/boda-susan?uuid_guess=guest-1',
    );
  });

  it('includes template copy and omits the URL line when includeUrlLine is false', () => {
    const body = buildGuestInviteBody({
      guestName: 'Alice',
      inviterName: 'Carlos',
      slug: 'boda-susan',
      guestId: 'guest-1',
      includeUrlLine: false,
    });

    expect(body).toContain('Hola Alice, Carlos te ha invitado a su evento.');
    expect(body).toContain(DEFAULT_INVITE_MESSAGE);
    expect(body).not.toContain('Ver invitación:');
    expect(body).toContain('¿Te gustaría confirmar tu asistencia?');
  });

  it('includes the invitation URL line by default', () => {
    const body = buildGuestInviteBody({
      guestName: 'Alice',
      inviterName: 'Carlos',
      slug: 'boda-susan',
      guestId: 'guest-1',
    });

    expect(body).toContain(
      'Ver invitación: https://invite.example.com/boda-susan?uuid_guess=guest-1',
    );
  });

  it('extracts preview image from hero background or assets.heroImage', () => {
    expect(
      extractInvitePreviewImage(
        JSON.stringify({
          sections: [
            { type: 'hero', data: { backgroundImage: 'https://cdn.example/hero.jpg' } },
          ],
          assets: { heroImage: 'https://cdn.example/asset.jpg' },
        }),
      ),
    ).toBe('https://cdn.example/hero.jpg');

    expect(
      extractInvitePreviewImage(
        JSON.stringify({
          sections: [],
          assets: { heroImage: 'https://cdn.example/asset.jpg' },
        }),
      ),
    ).toBe('https://cdn.example/asset.jpg');

    expect(extractInvitePreviewImage('not-json')).toBeUndefined();
  });

  it('allows only public https URLs for Telegram URL buttons', () => {
    expect(canUseTelegramUrlButton('https://invite.example.com/boda')).toBe(true);
    expect(
      canUseTelegramUrlButton('http://localhost:8095/boda?uuid_guess=1'),
    ).toBe(false);
    expect(canUseTelegramUrlButton('https://localhost/boda')).toBe(false);
    expect(canUseTelegramUrlButton('not-a-url')).toBe(false);
  });
});
