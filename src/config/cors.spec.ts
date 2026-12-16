import { corsOriginPolicy, corsOrigins, isLocalNetworkOrigin } from './cors';

describe('corsOrigins', () => {
  it('falls back to the localhost frontends when nothing is configured', () => {
    expect(corsOrigins({})).toEqual([
      'http://localhost:8090',
      'http://localhost:8091',
      'http://localhost:8095',
    ]);
  });

  it('uses the configured frontend URLs', () => {
    expect(
      corsOrigins({
        DASHBOARD_URL: 'https://admin.invitae.com',
        USER_DASHBOARD_URL: 'https://app.invitae.com',
        INVITATION_URL: 'https://invitae.com',
      }),
    ).toEqual(['https://admin.invitae.com', 'https://app.invitae.com', 'https://invitae.com']);
  });

  it('appends every comma-separated CORS_EXTRA_ORIGINS entry, trimmed', () => {
    expect(
      corsOrigins({
        CORS_EXTRA_ORIGINS: ' http://192.168.68.73:8091 , http://192.168.68.73:8095,',
      }),
    ).toEqual([
      'http://localhost:8090',
      'http://localhost:8091',
      'http://localhost:8095',
      'http://192.168.68.73:8091',
      'http://192.168.68.73:8095',
    ]);
  });

  it('ignores an empty CORS_EXTRA_ORIGINS', () => {
    expect(corsOrigins({ CORS_EXTRA_ORIGINS: '' })).toHaveLength(3);
  });
});

describe('isLocalNetworkOrigin', () => {
  it.each([
    'http://localhost:8095',
    'http://localhost',
    'https://localhost:3001',
    'http://app.localhost:5173',
    'http://127.0.0.1:8095',
    'http://[::1]:8095',
    'http://192.168.68.73:8095',
    'http://10.0.0.5:3000',
    'http://172.16.0.1:8091',
    'http://172.31.255.255:8090',
    'HTTP://LOCALHOST:5173',
  ])('accepts %s', (origin) => {
    expect(isLocalNetworkOrigin(origin)).toBe(true);
  });

  it.each([
    'https://invitae.com',
    'https://evil.example',
    'http://8.8.8.8:8095',
    'http://172.32.0.1:8095',
    'http://172.15.0.1:8095',
    'http://192.169.1.1',
    'http://localhost.evil.com',
    'http://192.168.1.1.evil.com',
    'ftp://localhost',
    'not a url',
    'null',
    'http://localhost@evil.com',
    'http://[::ffff:7f00:1]',
    'file://localhost',
  ])('rejects %s', (origin) => {
    expect(isLocalNetworkOrigin(origin)).toBe(false);
  });
});

describe('corsOriginPolicy', () => {
  function decide(env: Parameters<typeof corsOriginPolicy>[0], origin: string | undefined) {
    let result: { err: Error | null; allow: boolean | undefined } | undefined;
    corsOriginPolicy(env)(origin, (err, allow) => {
      result = { err, allow };
    });
    return result;
  }

  it('allows requests without an Origin header (curl, server to server)', () => {
    expect(decide({ NODE_ENV: 'production' }, undefined)).toEqual({ err: null, allow: true });
  });

  it('allows the configured origins in every environment', () => {
    const env = { NODE_ENV: 'production', INVITATION_URL: 'https://invitae.com' };
    expect(decide(env, 'https://invitae.com')).toEqual({ err: null, allow: true });
  });

  it('allows any localhost or private-network origin in development and test', () => {
    expect(decide({ NODE_ENV: 'development' }, 'http://192.168.68.73:8095')).toEqual({ err: null, allow: true });
    expect(decide({ NODE_ENV: 'test' }, 'http://localhost:5173')).toEqual({ err: null, allow: true });
  });

  it.each([undefined, '', 'prod', 'staging', 'Production', 'production'])(
    'fails closed for local-network origins when NODE_ENV is %p',
    (NODE_ENV) => {
      expect(decide({ NODE_ENV }, 'http://192.168.68.73:8095')).toEqual({ err: null, allow: false });
    },
  );

  it('rejects public origins outside production', () => {
    expect(decide({ NODE_ENV: 'development' }, 'https://evil.example')).toEqual({ err: null, allow: false });
  });

  it('rejects unlisted local-network origins in production', () => {
    expect(decide({ NODE_ENV: 'production' }, 'http://192.168.68.73:8095')).toEqual({ err: null, allow: false });
  });
});

