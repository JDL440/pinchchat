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
  token: string;
  authMode: AuthMode;
  clientId?: string;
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
    authMode: c.authMode === 'password' ? 'password' : 'token',
    ...(c.clientId ? { clientId: c.clientId } : {}),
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
    storeCredentials(active.url, active.token, active.authMode, active.clientId);
  } else if (state.connections.length === 0) {
    clearCredentials();
  }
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
    authMode: input.authMode === 'password' ? 'password' : 'token',
    ...(input.clientId ? { clientId: input.clientId } : {}),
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
  if (connectError && /missing[^.\n]*scope/i.test(connectError)) {
    return 'permissions-pending';
  }
  if (isConnecting || status === 'connecting') return 'connecting';
  if (status === 'connected') return 'connected';
  if (status === 'pairing') return 'pairing';
  if (connectError) return 'error';
  return 'disconnected';
}
