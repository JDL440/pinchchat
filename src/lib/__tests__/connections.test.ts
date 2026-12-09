import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
  getConnectionsState,
  getActiveConnection,
  addConnection,
  removeConnection,
  setActiveConnection,
  classifyConnectionHealth,
  resolveConnectionAuth,
  findConnectionByUrl,
  updateConnectionDeviceToken,
  upsertDeviceTokenForUrl,
} from '../connections';

// Mock localStorage (same pattern as credentials.test.ts)
const store: Record<string, string> = {};
const localStorageMock = {
  getItem: vi.fn((key: string) => store[key] ?? null),
  setItem: vi.fn((key: string, value: string) => {
    store[key] = value;
  }),
  removeItem: vi.fn((key: string) => {
    delete store[key];
  }),
};

Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock });

beforeEach(() => {
  for (const key of Object.keys(store)) delete store[key];
  vi.clearAllMocks();
});

describe('migration from legacy credentials', () => {
  it('returns an empty state when nothing is stored', () => {
    expect(getConnectionsState()).toEqual({ connections: [], activeId: null });
  });

  it('migrates a stored legacy credential into a named active connection', () => {
    store['pinchchat_credentials'] = JSON.stringify({ url: 'wss://gw.test', token: 'abc' });
    const state = getConnectionsState();
    expect(state.connections).toHaveLength(1);
    expect(state.connections[0]).toMatchObject({
      name: 'Default gateway',
      url: 'wss://gw.test',
      token: 'abc',
      authMode: 'token',
    });
    expect(state.activeId).toBe(state.connections[0].id);
    // Migration is persisted
    const persisted = JSON.parse(store['pod_connections']);
    expect(persisted.connections).toHaveLength(1);
    expect(persisted.activeId).toBe(state.connections[0].id);
  });

  it('preserves legacy authMode and clientId during migration', () => {
    store['pinchchat_credentials'] = JSON.stringify({
      url: 'wss://gw.test',
      token: 'abc',
      authMode: 'password',
      clientId: 'my-client',
    });
    const state = getConnectionsState();
    expect(state.connections[0]).toMatchObject({ authMode: 'password', clientId: 'my-client' });
  });

  it('prefers an existing connections store over legacy credentials', () => {
    store['pinchchat_credentials'] = JSON.stringify({ url: 'wss://legacy', token: 'old' });
    store['pod_connections'] = JSON.stringify({
      connections: [{ id: 'c1', name: 'Mine', url: 'wss://mine', token: 'tok', authMode: 'token' }],
      activeId: 'c1',
    });
    const state = getConnectionsState();
    expect(state.connections).toHaveLength(1);
    expect(state.connections[0].name).toBe('Mine');
  });

  it('drops malformed stored connections and repairs activeId', () => {
    store['pod_connections'] = JSON.stringify({
      connections: [
        { id: 'bad', name: 'No token', url: 'wss://x' },
        { id: 'good', name: 'Good', url: 'wss://good', token: 'tok', authMode: 'token' },
      ],
      activeId: 'bad',
    });
    const state = getConnectionsState();
    expect(state.connections.map((c) => c.id)).toEqual(['good']);
    expect(state.activeId).toBe('good');
  });
});

describe('addConnection', () => {
  it('adds a connection and makes the first one active, mirroring legacy credentials', () => {
    const { state, connection } = addConnection({ name: 'Hal', url: 'wss://hal', token: 't1' });
    expect(state.connections).toHaveLength(1);
    expect(state.activeId).toBe(connection.id);
    expect(JSON.parse(store['pinchchat_credentials'])).toMatchObject({ url: 'wss://hal', token: 't1' });
  });

  it('keeps the existing active connection when adding a second one', () => {
    const first = addConnection({ name: 'One', url: 'wss://one', token: 't1' });
    const { state } = addConnection({ name: 'Two', url: 'wss://two', token: 't2' });
    expect(state.connections).toHaveLength(2);
    expect(state.activeId).toBe(first.connection.id);
  });
});

describe('setActiveConnection', () => {
  it('switches the active connection and mirrors it to legacy credentials', () => {
    addConnection({ name: 'One', url: 'wss://one', token: 't1' });
    const { connection: two } = addConnection({ name: 'Two', url: 'wss://two', token: 't2' });
    const activated = setActiveConnection(two.id);
    expect(activated?.id).toBe(two.id);
    expect(getConnectionsState().activeId).toBe(two.id);
    expect(getActiveConnection()?.name).toBe('Two');
    expect(JSON.parse(store['pinchchat_credentials'])).toMatchObject({ url: 'wss://two', token: 't2' });
  });

  it('returns null for an unknown id', () => {
    addConnection({ name: 'One', url: 'wss://one', token: 't1' });
    expect(setActiveConnection('nope')).toBeNull();
  });
});

describe('removeConnection', () => {
  it('removes an inactive connection without changing the active one', () => {
    const { connection: one } = addConnection({ name: 'One', url: 'wss://one', token: 't1' });
    const { connection: two } = addConnection({ name: 'Two', url: 'wss://two', token: 't2' });
    const state = removeConnection(two.id);
    expect(state.connections.map((c) => c.id)).toEqual([one.id]);
    expect(state.activeId).toBe(one.id);
  });

  it('promotes the first remaining connection when the active one is removed', () => {
    const { connection: one } = addConnection({ name: 'One', url: 'wss://one', token: 't1' });
    addConnection({ name: 'Two', url: 'wss://two', token: 't2' });
    setActiveConnection(one.id);
    const state = removeConnection(one.id);
    expect(state.connections).toHaveLength(1);
    expect(state.activeId).toBe(state.connections[0].id);
    expect(JSON.parse(store['pinchchat_credentials'])).toMatchObject({ url: 'wss://two' });
  });

  it('clears legacy credentials when the last connection is removed', () => {
    const { connection } = addConnection({ name: 'One', url: 'wss://one', token: 't1' });
    const state = removeConnection(connection.id);
    expect(state).toEqual({ connections: [], activeId: null });
    expect(store['pinchchat_credentials']).toBeUndefined();
  });
});

describe('classifyConnectionHealth', () => {
  it('reports connected', () => {
    expect(classifyConnectionHealth('connected', false, null)).toBe('connected');
  });

  it('reports connecting while a connect attempt is in flight', () => {
    expect(classifyConnectionHealth('disconnected', true, null)).toBe('connecting');
  });

  it('reports pairing', () => {
    expect(classifyConnectionHealth('pairing', false, null)).toBe('pairing');
  });

  it('reports permissions-pending for a raw missing-scope gateway error', () => {
    expect(classifyConnectionHealth('disconnected', false, 'missing scope: operator.read')).toBe(
      'permissions-pending',
    );
  });

  it('reports permissions-pending for the translated missing-scope message', () => {
    expect(
      classifyConnectionHealth(
        'disconnected',
        false,
        'Token is missing the required scope: operator.read. Please make sure your OpenClaw token has operator-level permissions.',
      ),
    ).toBe('permissions-pending');
  });

  it('reports error for other connection errors', () => {
    expect(classifyConnectionHealth('disconnected', false, 'Invalid token')).toBe('error');
  });

  it('reports disconnected otherwise', () => {
    expect(classifyConnectionHealth('disconnected', false, null)).toBe('disconnected');
  });

  it('reports pairing even when a stale missing-scope error is present', () => {
    expect(classifyConnectionHealth('pairing', false, 'missing scope: operator.read')).toBe('pairing');
  });
});

describe('device tokens', () => {
  it('round-trips a deviceToken stored on a connection', () => {
    const { connection } = addConnection({
      name: 'Hal',
      url: 'wss://hal',
      token: 'bootstrap',
      deviceToken: 'dt-1',
    });
    expect(connection.deviceToken).toBe('dt-1');
    const persisted = JSON.parse(store['pod_connections']);
    expect(persisted.connections[0].deviceToken).toBe('dt-1');
    expect(getConnectionsState().connections[0].deviceToken).toBe('dt-1');
  });

  it('resolveConnectionAuth prefers the device token over the bootstrap token', () => {
    const { connection } = addConnection({
      name: 'Hal',
      url: 'wss://hal',
      token: 'bootstrap',
      deviceToken: 'dt-1',
    });
    expect(resolveConnectionAuth(connection)).toEqual({ token: 'dt-1', authMode: 'device' });
  });

  it('resolveConnectionAuth falls back to the bootstrap credentials', () => {
    const { connection } = addConnection({ name: 'Hal', url: 'wss://hal', token: 'pw', authMode: 'password' });
    expect(resolveConnectionAuth(connection)).toEqual({ token: 'pw', authMode: 'password' });
  });

  it('findConnectionByUrl finds by exact URL', () => {
    addConnection({ name: 'Hal', url: 'wss://hal', token: 't' });
    expect(findConnectionByUrl('wss://hal')?.name).toBe('Hal');
    expect(findConnectionByUrl('wss://nope')).toBeNull();
  });

  it('updateConnectionDeviceToken persists the token and switches the legacy mirror to device auth', () => {
    const { connection } = addConnection({ name: 'Hal', url: 'wss://hal', token: 'bootstrap' });
    const next = updateConnectionDeviceToken(connection.id, 'dt-9');
    expect(next?.connections[0].deviceToken).toBe('dt-9');
    expect(JSON.parse(store['pinchchat_credentials'])).toMatchObject({
      url: 'wss://hal',
      token: 'dt-9',
      authMode: 'device',
    });
  });

  it('updateConnectionDeviceToken returns null for an unknown id', () => {
    addConnection({ name: 'Hal', url: 'wss://hal', token: 't' });
    expect(updateConnectionDeviceToken('nope', 'dt-9')).toBeNull();
  });

  it('upsertDeviceTokenForUrl creates a connection when none matches', () => {
    const state = upsertDeviceTokenForUrl('wss://pod-gw', 'bootstrap-tok', 'dt-7');
    expect(state.connections).toHaveLength(1);
    expect(state.connections[0]).toMatchObject({
      url: 'wss://pod-gw',
      token: 'bootstrap-tok',
      deviceToken: 'dt-7',
    });
    expect(state.activeId).toBe(state.connections[0].id);
    expect(JSON.parse(store['pinchchat_credentials'])).toMatchObject({
      url: 'wss://pod-gw',
      token: 'dt-7',
      authMode: 'device',
    });
  });

  it('upsertDeviceTokenForUrl updates the matching connection without stealing the active one', () => {
    const { connection: active } = addConnection({ name: 'Active', url: 'wss://a', token: 'ta' });
    addConnection({ name: 'Other', url: 'wss://b', token: 'tb' });
    const state = upsertDeviceTokenForUrl('wss://b', 'tb', 'dt-b');
    expect(state.activeId).toBe(active.id);
    expect(state.connections.find((c) => c.url === 'wss://b')?.deviceToken).toBe('dt-b');
    // Legacy mirror still reflects the active (bootstrap) connection
    expect(JSON.parse(store['pinchchat_credentials'])).toMatchObject({ url: 'wss://a', token: 'ta' });
  });

  it('migrates a legacy device-mode credential into a connection with a deviceToken', () => {
    store['pinchchat_credentials'] = JSON.stringify({
      url: 'wss://gw.test',
      token: 'dt-legacy',
      authMode: 'device',
    });
    const state = getConnectionsState();
    expect(state.connections[0].deviceToken).toBe('dt-legacy');
    expect(resolveConnectionAuth(state.connections[0])).toEqual({
      token: 'dt-legacy',
      authMode: 'device',
    });
  });
});
