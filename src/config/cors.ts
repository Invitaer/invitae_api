export interface CorsEnv {
  DASHBOARD_URL?: string;
  USER_DASHBOARD_URL?: string;
  INVITATION_URL?: string;
  CORS_EXTRA_ORIGINS?: string;
  NODE_ENV?: string;
}

/**
 * Origins allowed to send credentials. `Access-Control-Allow-Origin: *` is
 * INVALID together with credentials, so once cookies are in play the allow-list
 * has to be explicit — a wildcard makes the browser reject every response.
 *
 * The frontend URLs stay single-valued because they double as OAuth and
 * email redirect targets; extra origins (e.g. the LAN IP used to open the
 * dashboards from another device) go in CORS_EXTRA_ORIGINS, comma-separated.
 */
export function corsOrigins(env: CorsEnv): string[] {
  const extra = (env.CORS_EXTRA_ORIGINS ?? '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

  return [
    env.DASHBOARD_URL ?? 'http://localhost:8090',
    env.USER_DASHBOARD_URL ?? 'http://localhost:8091',
    env.INVITATION_URL ?? 'http://localhost:8095',
    ...extra,
  ];
}

const PRIVATE_IPV4 = [
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  /^192\.168\.\d{1,3}\.\d{1,3}$/,
  /^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/,
];

/**
 * True for http(s) origins on this machine or the local network: localhost
 * (and *.localhost), loopback and private IPv4 ranges, on any port.
 */
export function isLocalNetworkOrigin(origin: string): boolean {
  let url: URL;
  try {
    url = new URL(origin);
  } catch {
    return false;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;

  const host = url.hostname;
  if (host === 'localhost' || host.endsWith('.localhost') || host === '[::1]') return true;
  return PRIVATE_IPV4.some((range) => range.test(host));
}

// Only these environments open CORS to the local network.
const LOCAL_NETWORK_ENVS = new Set(['development', 'test']);

type OriginCallback = (err: Error | null, allow?: boolean) => void;

/**
 * CORS origin check. The configured frontends are always allowed. In
 * development and test any localhost or private-network origin is allowed too,
 * so the apps can be opened by localhost or by LAN IP (e.g. from a phone) on any
 * port without listing each one. Any other NODE_ENV (unset, 'prod', 'staging',
 * 'production') fails closed. Public origins are never allowed implicitly: the
 * API sends credentials, so a wildcard would let any site act as the user.
 */
export function corsOriginPolicy(env: CorsEnv) {
  const allowed = new Set(corsOrigins(env));
  const allowLocalNetwork = LOCAL_NETWORK_ENVS.has(env.NODE_ENV ?? '');

  return (origin: string | undefined, callback: OriginCallback): void => {
    if (!origin) return callback(null, true);
    callback(null, allowed.has(origin) || (allowLocalNetwork && isLocalNetworkOrigin(origin)));
  };
}

