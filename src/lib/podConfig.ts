/**
 * Pod runtime configuration.
 *
 * A Pod deployment serves a `pod.config.json` next to the app (injected by
 * the edge/reverse-proxy layer, never committed to this repo — see
 * pod.config.example.json). When present and the current path matches one of
 * the configured instances, Pod skips the manual login screen entirely: the
 * edge has already authenticated the person, and the config carries the
 * connection details for *their* instance.
 *
 * When no config is served (plain PinchChat-style self-hosting, local dev),
 * every function here resolves to null and the classic URL+token login flow
 * is used unchanged.
 */

export type PodMode = 'full' | 'kid' | 'shared';

export interface PodGatewayConfig {
  url: string;
  token: string;
}

export interface PodInstance {
  id: string;
  route: string;
  displayName: string;
  ownerEmail?: string;
  mode: PodMode;
  /** Parent instance route that receives this instance's approval requests (kid mode). */
  approvalRouteTo?: string;
  gateway?: PodGatewayConfig;
}

export interface PodConfig {
  household?: { name?: string; timezone?: string };
  instances: PodInstance[];
}

export interface ResolvedPodInstance {
  config: PodConfig;
  instance: PodInstance;
}

const VALID_MODES: ReadonlySet<string> = new Set(['full', 'kid', 'shared']);

function normalizeRoute(route: string): string {
  const trimmed = route.trim();
  if (!trimmed) return '/';
  return trimmed.length > 1 && trimmed.endsWith('/') ? trimmed.slice(0, -1) : trimmed;
}

function parseInstance(raw: unknown): PodInstance | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (typeof obj.id !== 'string' || typeof obj.route !== 'string') return null;
  const mode = typeof obj.mode === 'string' && VALID_MODES.has(obj.mode) ? (obj.mode as PodMode) : 'full';
  let gateway: PodGatewayConfig | undefined;
  if (obj.gateway && typeof obj.gateway === 'object') {
    const gw = obj.gateway as Record<string, unknown>;
    if (typeof gw.url === 'string' && typeof gw.token === 'string' && gw.url && gw.token) {
      gateway = { url: gw.url, token: gw.token };
    }
  }
  return {
    id: obj.id,
    route: normalizeRoute(obj.route),
    displayName: typeof obj.displayName === 'string' && obj.displayName ? obj.displayName : obj.id,
    ownerEmail: typeof obj.ownerEmail === 'string' ? obj.ownerEmail : undefined,
    mode,
    approvalRouteTo: typeof obj.approvalRouteTo === 'string' ? obj.approvalRouteTo : undefined,
    gateway,
  };
}

export function parsePodConfig(raw: unknown): PodConfig | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  if (!Array.isArray(obj.instances)) return null;
  const instances = obj.instances.map(parseInstance).filter((i): i is PodInstance => i !== null);
  if (instances.length === 0) return null;
  const household =
    obj.household && typeof obj.household === 'object'
      ? (obj.household as PodConfig['household'])
      : undefined;
  return { household, instances };
}

/** Match an instance whose route is the path itself or a path prefix segment. */
export function resolveInstanceForPath(config: PodConfig, pathname: string): PodInstance | null {
  const path = normalizeRoute(pathname || '/');
  for (const instance of config.instances) {
    if (instance.route === '/') return instance;
    if (path === instance.route || path.startsWith(instance.route + '/')) return instance;
  }
  return null;
}

/**
 * Resolve a configured gateway URL to an absolute WebSocket URL.
 * Deployments may use the literal 'auto' (same-origin, path /gw) or a
 * path-only value ('/gw') so the same config works over LAN, Tailscale,
 * or the production edge without rewriting URLs per host.
 */
export function resolveGatewayUrl(
  gateway: PodGatewayConfig,
  loc: { protocol: string; host: string } = window.location,
): string {
  if (gateway.url === 'auto') {
    return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}/gw`;
  }
  if (gateway.url.startsWith('/')) {
    return `${loc.protocol === 'https:' ? 'wss' : 'ws'}://${loc.host}${gateway.url}`;
  }
  return gateway.url;
}

export async function loadPodConfig(
  fetchImpl: typeof fetch = fetch,
  url = '/pod.config.json',
): Promise<PodConfig | null> {
  try {
    const res = await fetchImpl(url, { cache: 'no-store' });
    if (!res.ok) return null;
    return parsePodConfig(await res.json());
  } catch {
    return null;
  }
}

export async function loadPodInstance(
  pathname: string = window.location.pathname,
  fetchImpl: typeof fetch = fetch,
): Promise<ResolvedPodInstance | null> {
  const config = await loadPodConfig(fetchImpl);
  if (!config) return null;
  const instance = resolveInstanceForPath(config, pathname);
  return instance ? { config, instance } : null;
}
