import {
  getStoredCredentials,
  storeCredentials,
  clearCredentials,
  type AuthMode,
} from './credentials';
import { genId } from './utils';
import type { ConnectionStatus } from '../types';

/**
 * Pod connections manager — a named list of gateway connections persisted
 * in localStorage, with one active connection at a time.
 *
 * The legacy single-credential storage (`pinchchat_credentials`, see
 * credentials.ts) remains the boot-time fallback used by useGateway, so the
 * active connection is mirrored into it on every mutation. On first use,
 * an existing legacy credential is migrated into a single named connection
 * so existing users keep their saved gateway.
 */

const CONNECTIONS_KEY = 'pod_connections';

export interface Connection {
  id: string;
  name: string;
  url: string;
  /** Bootstrap credential (shared token or password) used for first connect / re-pairing. */
  token: string;
  authMode: AuthMode;
  clientId?: string;
  /**
   * Device token minted by the gateway when this device was paired for
   * this connection. When present it takes precedence over the bootstrap
   * token: connects present it as the auth token with authMode 'device'.
   */
  deviceToken?: string;
}

export interface ConnectionsState {
  connections: Connection[];
  activeId: string | null;
}

export interface NewConnection {
  name: string;
  url: string;
  token: string;
  authMode?: AuthMode;
  clientId?: string;
  deviceToken?: string;
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function isValidConnection(value: unknown): value is Connection {
  if (!value || typeof value !== 'object') return false;
  const c = value as Record<string, unknown>;
  return (
    isNonEmptyString(c.id) &&
    isNonEmptyString(c.name) &&
    isNonEmptyString(c.url) &&
    isNonEmptyString(c.token)
  );
}

function normalizeConnection(c: Connection): Connection {
  return {
    id: c.id,
    name: c.name,
    url: c.url,
    token: c.token,
    authMode: c.authMode === 'password' || c.authMode === 'device' ? c.authMode : 'token',
    ...(c.clientId ? { clientId: c.clientId } : {}),
    ...(isNonEmptyString(c.deviceToken) ? { deviceToken: c.deviceToken } : {}),
  };
}

function persist(state: ConnectionsState) {
  try {
    localStorage.setItem(CONNECTIONS_KEY, JSON.stringify(state));
  } catch {
    // Storage may be unavailable (private mode quota) — state still works in memory.
  }
}

/** Keep the legacy single-credential slot in sync with the active connection. */
function syncLegacyMirror(state: ConnectionsState) {
  const active = state.connections.find((c) => c.id === state.activeId);
  if (active) {
    const auth = resolveConnectionAuth(active);
    storeCredentials(active.url, auth.token, auth.authMode, active.clientId);
  } else if (state.connections.length === 0) {
    clearCredentials();
  }
}

/**
 * The credentials a connect should present for a connection: the paired
 * device token when one has been minted, otherwise the bootstrap token.
 */
export function resolveConnectionAuth(connection: Connection): { token: string; authMode: AuthMode } {
  if (isNonEmptyString(connection.deviceToken)) {
    return { token: connection.deviceToken, authMode: 'device' };
  }
  return { token: connection.token, authMode: connection.authMode };
}

export function findConnectionByUrl(
  url: string,
  state: ConnectionsState = getConnectionsState(),
): Connection | null {
  return state.connections.find((c) => c.url === url) ?? null;
}

function readStoredState(): ConnectionsState | null {
  try {
    const raw = localStorage.getItem(CONNECTIONS_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!Array.isArray(parsed.connections)) return null;
    const connections = parsed.connections.filter(isValidConnection).map(normalizeConnection);
    const activeId =
      typeof parsed.activeId === 'string' && connections.some((c) => c.id === parsed.activeId)
        ? parsed.activeId
        : (connections[0]?.id ?? null);
    return { connections, activeId };
  } catch {
    return null;
  }
}

/**
 * Load the connections state. If no connections store exists yet but a
 * legacy single credential does, migrate it into one named connection
 * (and persist the result) so existing behavior is preserved.
 */
export function getConnectionsState(): ConnectionsState {
  const stored = readStoredState();
  if (stored) return stored;

  const legacy = getStoredCredentials();
  if (legacy) {
    const connection: Connection = {
      id: genId('conn'),
      name: 'Default gateway',
      url: legacy.url,
      token: legacy.token,
      authMode: legacy.authMode === 'password' ? 'password' : 'token',
      ...(legacy.clientId ? { clientId: legacy.clientId } : {}),
      // A legacy slot in 'device' mode holds a minted device token in its
      // token field — keep it as the device token (the bootstrap token is
      // no longer known, so the token doubles as the re-pair fallback).
      ...(legacy.authMode === 'device' ? { deviceToken: legacy.token } : {}),
    };
    const state: ConnectionsState = { connections: [connection], activeId: connection.id };
    persist(state);
    return state;
  }

  return { connections: [], activeId: null };
}

export function getActiveConnection(state: ConnectionsState = getConnectionsState()): Connection | null {
  return state.connections.find((c) => c.id === state.activeId) ?? null;
}

export function addConnection(input: NewConnection): { state: ConnectionsState; connection: Connection } {
  const state = getConnectionsState();
  const connection: Connection = {
    id: genId('conn'),
    name: input.name,
    url: input.url,
    token: input.token,
    authMode: input.authMode === 'password' || input.authMode === 'device' ? input.authMode : 'token',
    ...(input.clientId ? { clientId: input.clientId } : {}),
    ...(isNonEmptyString(input.deviceToken) ? { deviceToken: input.deviceToken } : {}),
  };
  const next: ConnectionsState = {
    connections: [...state.connections, connection],
    // First connection becomes active automatically
    activeId: state.activeId ?? connection.id,
  };
  persist(next);
  syncLegacyMirror(next);
  return { state: next, connection };
}

export function removeConnection(id: string): ConnectionsState {
  const state = getConnectionsState();
  const connections = state.connections.filter((c) => c.id !== id);
  const next: ConnectionsState = {
    connections,
    activeId: state.activeId === id ? (connections[0]?.id ?? null) : state.activeId,
  };
  persist(next);
  syncLegacyMirror(next);
  return next;
}

export function setActiveConnection(id: string): Connection | null {
  const state = getConnectionsState();
  const connection = state.connections.find((c) => c.id === id);
  if (!connection) return null;
  const next: ConnectionsState = { connections: state.connections, activeId: id };
  persist(next);
  syncLegacyMirror(next);
  return connection;
}

/**
 * Persist a device token minted by the gateway for a known connection.
 * Returns the updated state, or null when the id is unknown.
 */
export function updateConnectionDeviceToken(id: string, deviceToken: string): ConnectionsState | null {
  if (!isNonEmptyString(deviceToken)) return null;
  const state = getConnectionsState();
  if (!state.connections.some((c) => c.id === id)) return null;
  const next: ConnectionsState = {
    connections: state.connections.map((c) => (c.id === id ? { ...c, deviceToken } : c)),
    activeId: state.activeId,
  };
  persist(next);
  syncLegacyMirror(next);
  return next;
}

/**
 * Persist a device token for a gateway URL that may not have a saved
 * connection yet (Pod-provisioned or classic-login flows). Updates the
 * matching connection when one exists; otherwise creates one from the
 * bootstrap credentials used for the connect. The active connection is
 * only changed when there is none.
 */
export function upsertDeviceTokenForUrl(
  url: string,
  bootstrapToken: string,
  deviceToken: string,
): ConnectionsState {
  const state = getConnectionsState();
  const existing = state.connections.find((c) => c.url === url);
  if (existing) {
    return updateConnectionDeviceToken(existing.id, deviceToken) ?? state;
  }
  const connection: Connection = {
    id: genId('conn'),
    name: 'Default gateway',
    url,
    token: bootstrapToken,
    authMode: 'token',
    deviceToken,
  };
  const next: ConnectionsState = {
    connections: [...state.connections, connection],
    activeId: state.activeId ?? connection.id,
  };
  persist(next);
  syncLegacyMirror(next);
  return next;
}

/**
 * Live status of the active connection, derived from the gateway hook
 * state. A gateway rejection mentioning a missing scope gets its own
 * state so the UI can say "connected, permissions pending" in plain
 * language instead of failing silently.
 */
export type ConnectionHealth =
  | 'connected'
  | 'connecting'
  | 'pairing'
  | 'permissions-pending'
  | 'error'
  | 'disconnected';

export function classifyConnectionHealth(
  status: ConnectionStatus,
  isConnecting: boolean,
  connectError: string | null,
): ConnectionHealth {
  // A live pairing status outranks any stale error text — the device is
  // waiting on an operator approval, not on a permissions fix.
  if (status === 'pairing') return 'pairing';
  if (connectError && /missing[^.\n]*scope/i.test(connectError)) {
    return 'permissions-pending';
  }
  if (isConnecting || status === 'connecting') return 'connecting';
  if (status === 'connected') return 'connected';
  if (connectError) return 'error';
  return 'disconnected';
}
