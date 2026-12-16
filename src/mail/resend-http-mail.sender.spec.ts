import { ResendHttpMailSender, ResendHttpMailConfig } from './resend-http-mail.sender';
import { RenderedEmail } from './mail.templates';

const EMAIL: RenderedEmail = {
  subject: 'Asunto de prueba',
  html: '<p>cuerpo</p>',
  text: 'cuerpo',
};

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('ResendHttpMailSender', () => {
  const fetchMock = jest.fn<Promise<Response>, Parameters<typeof fetch>>();
  const CONFIG: ResendHttpMailConfig = {
    apiKey: 're_test_key',
    from: 'Invitae <no-reply@invitae.test>',
    fetch: fetchMock as unknown as typeof fetch,
  };

  beforeEach(() => {
    fetchMock.mockReset();
  });

  it('posts the rendered email to the Resend emails endpoint with the API key', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 'email-1' }));

    await new ResendHttpMailSender(CONFIG).send('guest@example.com', EMAIL);

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init?.method).toBe('POST');
    expect(init?.headers).toEqual({
      Authorization: 'Bearer re_test_key',
      'Content-Type': 'application/json',
    });
    expect(JSON.parse(init?.body as string)).toEqual({
      from: 'Invitae <no-reply@invitae.test>',
      to: ['guest@example.com'],
      subject: 'Asunto de prueba',
      html: '<p>cuerpo</p>',
      text: 'cuerpo',
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('returns ok with the Resend email id as messageId', async () => {
    fetchMock.mockResolvedValue(jsonResponse(200, { id: 'email-1' }));

    const result = await new ResendHttpMailSender(CONFIG).send('guest@example.com', EMAIL);

    expect(result).toEqual({ ok: true, messageId: 'email-1' });
  });

  it('maps a Resend error response to a failure carrying its status and message', async () => {
    fetchMock.mockResolvedValue(
      jsonResponse(403, {
        statusCode: 403,
        name: 'validation_error',
        message: 'You can only send testing emails to your own email address',
      }),
    );

    const result = await new ResendHttpMailSender(CONFIG).send('guest@example.com', EMAIL);

    expect(result).toEqual({
      ok: false,
      error: 'Resend 403: You can only send testing emails to your own email address',
    });
  });

  it('falls back to the HTTP status when the error body is not JSON', async () => {
    fetchMock.mockResolvedValue(new Response('Bad Gateway', { status: 502 }));

    const result = await new ResendHttpMailSender(CONFIG).send('guest@example.com', EMAIL);

    expect(result).toEqual({ ok: false, error: 'Resend 502' });
  });

  it('never throws on a network failure', async () => {
    fetchMock.mockRejectedValue(new Error('getaddrinfo ENOTFOUND api.resend.com'));

    const result = await new ResendHttpMailSender(CONFIG).send('guest@example.com', EMAIL);

    expect(result).toEqual({ ok: false, error: 'getaddrinfo ENOTFOUND api.resend.com' });
  });
});
