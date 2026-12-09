import { useState } from 'react';
import { Plus, Trash2, Plug, Check } from 'lucide-react';
import {
  getConnectionsState,
  addConnection,
  removeConnection,
  setActiveConnection,
  classifyConnectionHealth,
  type Connection,
  type ConnectionHealth,
  type ConnectionsState,
} from '../lib/connections';
import type { ConnectionStatus } from '../types';

export interface ConnectionsPanelProps {
  /** Live gateway status for the active connection */
  status: ConnectionStatus;
  isConnecting: boolean;
  /** User-facing connection error from the gateway hook, if any */
  connectError: string | null;
  /** Pending device-pairing request id awaiting operator approval, if known */
  pairingRequestId?: string | null;
  /** Connect (or reconnect) using the given connection — the existing login flow */
  onConnect: (connection: Connection) => void;
}

const healthLabels: Record<ConnectionHealth, string> = {
  connected: 'Connected',
  connecting: 'Connecting…',
  pairing: 'Pairing approval needed',
  'permissions-pending': 'Connected — permissions pending',
  error: 'Connection error',
  disconnected: 'Disconnected',
};

const healthStyles: Record<ConnectionHealth, string> = {
  connected: 'border-emerald-400/40 bg-emerald-400/10 text-emerald-300',
  connecting: 'border-pc-border bg-[var(--pc-hover)] text-pc-text-muted',
  pairing: 'border-amber-400/40 bg-amber-400/10 text-amber-300',
  'permissions-pending': 'border-amber-400/40 bg-amber-400/10 text-amber-300',
  error: 'border-red-400/40 bg-red-400/10 text-red-300',
  disconnected: 'border-pc-border bg-[var(--pc-hover)] text-pc-text-muted',
};

function HealthBadge({ health }: { health: ConnectionHealth }) {
  return (
    <span
      className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-medium shrink-0 ${healthStyles[health]}`}
      data-health={health}
    >
      {health === 'connected' && <Check size={10} />}
      {healthLabels[health]}
    </span>
  );
}

const inputClass =
  'w-full rounded-xl border border-pc-border bg-[var(--pc-bg-surface)] px-3 py-2 text-xs text-pc-text placeholder:text-pc-text-faint focus:outline-none focus:border-pc-accent/50';

export function ConnectionsPanel({ status, isConnecting, connectError, pairingRequestId, onConnect }: ConnectionsPanelProps) {
  const [state, setState] = useState<ConnectionsState>(() => getConnectionsState());
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [formError, setFormError] = useState<string | null>(null);

  const health = classifyConnectionHealth(status, isConnecting, connectError);
  const activeId = state.activeId;

  const handleAdd = () => {
    if (!name.trim() || !url.trim() || !token.trim()) {
      setFormError('Name, URL and token are all required.');
      return;
    }
    if (!/^wss?:\/\//.test(url.trim())) {
      setFormError('URL must start with ws:// or wss://');
      return;
    }
    const { state: next, connection } = addConnection({
      name: name.trim(),
      url: url.trim(),
      token: token.trim(),
    });
    setState(next);
    setName('');
    setUrl('');
    setToken('');
    setFormError(null);
    setShowForm(false);
    // Adding the first connection activates it — connect right away.
    if (next.activeId === connection.id) {
      onConnect(connection);
    }
  };

  const handleSwitch = (connection: Connection) => {
    const activated = setActiveConnection(connection.id);
    setState(getConnectionsState());
    if (activated) onConnect(activated);
  };

  const handleDelete = (connection: Connection) => {
    setState(removeConnection(connection.id));
  };

  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-pc-text-faint font-semibold mb-2">
        Connections
      </div>
      <p className="text-[11px] text-pc-text-faint mb-3">
        Saved gateways for this device. Switching reconnects immediately.
      </p>

      {state.connections.length === 0 && !showForm && (
        <div className="text-xs text-pc-text-muted py-2">No connections saved yet.</div>
      )}

      <div className="space-y-2">
        {state.connections.map((connection) => {
          const isActive = connection.id === activeId;
          return (
            <div
              key={connection.id}
              className={`rounded-2xl border px-3 py-2.5 ${
                isActive ? 'border-pc-accent/40 bg-pc-accent/5' : 'border-pc-border bg-[var(--pc-bg-surface)]/70'
              }`}
            >
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-medium text-pc-text truncate">{connection.name}</div>
                  <div className="text-[11px] text-pc-text-faint truncate">{connection.url}</div>
                </div>
                {isActive ? (
                  <HealthBadge health={health} />
                ) : (
                  <span className="inline-flex items-center px-2 py-0.5 rounded-full border border-pc-border text-[10px] text-pc-text-faint shrink-0">
                    Saved
                  </span>
                )}
                {!isActive && (
                  <button
                    onClick={() => handleSwitch(connection)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-pc-border text-[11px] text-pc-text-secondary hover:bg-[var(--pc-hover)] transition-colors shrink-0"
                    aria-label={`Connect to ${connection.name}`}
                  >
                    <Plug size={11} />
                    Connect
                  </button>
                )}
                <button
                  onClick={() => handleDelete(connection)}
                  className="h-7 w-7 rounded-lg flex items-center justify-center text-pc-text-faint hover:text-red-300 hover:bg-red-400/10 transition-colors shrink-0"
                  aria-label={`Delete connection ${connection.name}`}
                >
                  <Trash2 size={13} />
                </button>
              </div>
              {isActive && health === 'pairing' && (
                <div className="mt-2 text-[11px] leading-relaxed text-amber-200/90" role="status">
                  This device is waiting for an operator to approve its pairing request on
                  the gateway. Once approved, it reconnects with its own device token.
                  {pairingRequestId ? (
                    <div className="mt-1">
                      Approve it with:{' '}
                      <code className="font-mono text-[11px] text-pc-text break-all">
                        openclaw devices approve {pairingRequestId}
                      </code>
                    </div>
                  ) : (
                    <div className="mt-1 text-pc-text-faint">
                      Approve it with <code className="font-mono text-[11px]">openclaw devices approve</code> on the gateway host.
                    </div>
                  )}
                </div>
              )}
              {isActive && health === 'permissions-pending' && (
                <div className="mt-2 text-[11px] leading-relaxed text-amber-200/90" role="status">
                  The gateway accepted this connection, but the token is missing operator
                  permissions, so chat is paused. Add the missing scope to the token in your
                  OpenClaw configuration, then reconnect.
                  {connectError && <div className="mt-1 text-pc-text-faint">{connectError}</div>}
                </div>
              )}
              {isActive && health === 'error' && connectError && (
                <div className="mt-2 text-[11px] leading-relaxed text-red-200/90" role="alert">
                  {connectError}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {showForm ? (
        <div className="mt-3 rounded-2xl border border-pc-border bg-[var(--pc-bg-surface)]/70 p-3 space-y-2">
          <input
            className={inputClass}
            placeholder="Name (e.g. My Hal)"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Connection name"
          />
          <input
            className={inputClass}
            placeholder="Gateway URL (wss://…)"
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            aria-label="Gateway URL"
          />
          <input
            className={inputClass}
            placeholder="Token"
            type="password"
            value={token}
            onChange={(e) => setToken(e.target.value)}
            aria-label="Token"
          />
          {formError && (
            <div className="text-[11px] text-red-300" role="alert">
              {formError}
            </div>
          )}
          <div className="flex gap-2 pt-1">
            <button
              onClick={handleAdd}
              className="flex-1 px-3 py-2 rounded-xl bg-pc-accent text-white text-xs font-medium hover:opacity-90 transition-opacity"
            >
              Add connection
            </button>
            <button
              onClick={() => {
                setShowForm(false);
                setFormError(null);
              }}
              className="px-3 py-2 rounded-xl border border-pc-border text-xs text-pc-text-secondary hover:bg-[var(--pc-hover)] transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="mt-3 inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-pc-border text-xs text-pc-text-secondary hover:bg-[var(--pc-hover)] transition-colors"
          aria-label="Add connection"
        >
          <Plus size={13} />
          Add connection
        </button>
      )}
    </div>
  );
}
