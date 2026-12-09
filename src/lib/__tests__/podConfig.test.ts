import { describe, it, expect, vi } from 'vitest';
import { parsePodConfig, resolveInstanceForPath, loadPodConfig, loadPodInstance, resolveGatewayUrl } from '../podConfig';

const RAW = {
  household: { name: 'The Examples', timezone: 'America/New_York' },
  instances: [
    {
      id: 'alex',
      route: '/alex',
      displayName: "Alex's Hal",
      ownerEmail: 'alex@example.com',
      mode: 'full',
      gateway: { url: 'wss://home.example.com/alex-gw', token: 'tok-alex' },
    },
    {
      id: 'kid1',
      route: '/kid1/',
      displayName: "Kid's Hal",
      mode: 'kid',
      approvalRouteTo: '/alex',
    },
    { id: 'household', route: '/household', displayName: 'House Hal', mode: 'shared' },
  ],
};

describe('parsePodConfig', () => {
  it('parses a valid config and normalizes routes', () => {
    const config = parsePodConfig(RAW);
    expect(config).not.toBeNull();
    expect(config!.instances).toHaveLength(3);
    expect(config!.instances[1].route).toBe('/kid1');
    expect(config!.instances[0].gateway).toEqual({ url: 'wss://home.example.com/alex-gw', token: 'tok-alex' });
    expect(config!.instances[1].gateway).toBeUndefined();
    expect(config!.instances[1].approvalRouteTo).toBe('/alex');
  });

  it('defaults an unknown or missing mode to full', () => {
    const config = parsePodConfig({ instances: [{ id: 'x', route: '/x', mode: 'weird' }] });
    expect(config!.instances[0].mode).toBe('full');
  });

  it('rejects non-objects, missing instances, and empty instance lists', () => {
    expect(parsePodConfig(null)).toBeNull();
    expect(parsePodConfig('nope')).toBeNull();
    expect(parsePodConfig({})).toBeNull();
    expect(parsePodConfig({ instances: [] })).toBeNull();
    expect(parsePodConfig({ instances: [{ route: '/x' }] })).toBeNull();
  });

  it('drops a gateway block with missing fields', () => {
    const config = parsePodConfig({
      instances: [{ id: 'x', route: '/x', gateway: { url: 'wss://h' } }],
    });
    expect(config!.instances[0].gateway).toBeUndefined();
  });
});

describe('resolveInstanceForPath', () => {
  const config = parsePodConfig(RAW)!;

  it('matches the exact route', () => {
    expect(resolveInstanceForPath(config, '/alex')?.id).toBe('alex');
  });

  it('matches nested paths under a route', () => {
    expect(resolveInstanceForPath(config, '/kid1/session/abc')?.id).toBe('kid1');
  });

  it('does not match a merely similar prefix', () => {
    expect(resolveInstanceForPath(config, '/alexander')).toBeNull();
  });

  it('returns null for unknown paths', () => {
    expect(resolveInstanceForPath(config, '/nobody')).toBeNull();
    expect(resolveInstanceForPath(config, '/')).toBeNull();
  });
});

describe('resolveGatewayUrl', () => {
  const httpLoc = { protocol: 'http:', host: '10.0.0.54:18900' };
  const httpsLoc = { protocol: 'https:', host: 'pod.example.com' };

  it('passes absolute URLs through unchanged', () => {
    expect(resolveGatewayUrl({ url: 'wss://gw.example.com:18789', token: 't' }, httpLoc)).toBe(
      'wss://gw.example.com:18789',
    );
  });

  it("resolves 'auto' to the same origin with the /gw path", () => {
    expect(resolveGatewayUrl({ url: 'auto', token: 't' }, httpLoc)).toBe('ws://10.0.0.54:18900/gw');
    expect(resolveGatewayUrl({ url: 'auto', token: 't' }, httpsLoc)).toBe('wss://pod.example.com/gw');
  });

  it('resolves path-only URLs against the current origin', () => {
    expect(resolveGatewayUrl({ url: '/gateway', token: 't' }, httpsLoc)).toBe('wss://pod.example.com/gateway');
  });
});

function fakeFetch(response: { ok: boolean; body?: unknown }) {
  return vi.fn(async () => ({
    ok: response.ok,
    json: async () => response.body,
  })) as unknown as typeof fetch;
}

describe('loadPodConfig / loadPodInstance', () => {
  it('returns null when the config file is absent (404)', async () => {
    expect(await loadPodConfig(fakeFetch({ ok: false }))).toBeNull();
  });

  it('returns null when fetch throws', async () => {
    const throwing = vi.fn(async () => {
      throw new Error('network');
    }) as unknown as typeof fetch;
    expect(await loadPodConfig(throwing)).toBeNull();
  });

  it('resolves the instance for the current path', async () => {
    const resolved = await loadPodInstance('/kid1', fakeFetch({ ok: true, body: RAW }));
    expect(resolved?.instance.id).toBe('kid1');
    expect(resolved?.instance.mode).toBe('kid');
    expect(resolved?.config.household?.name).toBe('The Examples');
  });

  it('returns null when no instance matches the path', async () => {
    expect(await loadPodInstance('/zzz', fakeFetch({ ok: true, body: RAW }))).toBeNull();
  });
});
