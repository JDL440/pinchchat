import { genId } from './utils';
import type { DeviceIdentity } from './deviceIdentity';
import { buildDeviceAuthPayload, signPayload } from './deviceIdentity';
import type { AuthMode } from './credentials';

/** Debug logger — enable with localStorage.setItem('pinchchat:debug', '1') */
const isDebug = () => {
  try { return localStorage.getItem('pinchchat:debug') === '1'; } catch { return false; }
};
const log = (...args: unknown[]) => { if (isDebug()) console.log('[GW]', ...args); };

/** JSON-safe payload type used for gateway messages. */
export type JsonPayload = Record<string, unknown>;

export type GatewayEventHandler = (event: string, payload: JsonPayload) => void;
export type GatewayResponseHandler = (id: string, ok: boolean, payload: JsonPayload) => void;

/** Shape of an incoming WebSocket message from the gateway. */
interface GatewayMessage {
  type: 'event' | 'res';
  // event fields
  event?: string;
  payload?: JsonPayload;
  // response fields
  id?: string;
  ok?: boolean;
  error?: string;
}

export type GatewayStatus = 'disconnected' | 'connecting' | 'connected' | 'pairing';

/** Pull a pairing request id out of a structured gateway error, wherever it nests. */
function extractPairingRequestId(errObj: Record<string, unknown> | undefined): string | null {
  if (!errObj) return null;
  const details = errObj.details as Record<string, unknown> | undefined;
  const candidates: unknown[] = [
    details?.requestId,
    details?.request_id,
    details?.id,
    errObj.requestId,
    errObj.request_id,
  ];
  for (const candidate of candidates) {
    if (typeof candidate === 'string' && candidate) return candidate;
  }
  return null;
}

export class GatewayClient {
  private ws: WebSocket | null = null;
  private pendingRequests = new Map<string, { resolve: (v: JsonPayload) => void; reject: (e: unknown) => void }>();
  private eventHandlers: GatewayEventHandler[] = [];
  private _onStatus: (s: GatewayStatus) => void = () => {};
  private _onConnectError: (err: string) => void = () => {};
  private _onDeviceToken: (token: string) => void = () => {};
  private _onPairingRequired: (requestId: string | null) => void = () => {};
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private connected = false;
  private autoReconnect = true;
  private connectNonce: string | null = null;
  private connectTs: number | null = null;
  private _deviceToken: string | null = null;
  private _pairingRequestId: string | null = null;

  private wsUrl: string;
  private authToken: string;
  private authMode: AuthMode = 'token';
  private deviceIdentity: DeviceIdentity | null = null;
  private clientId: string;

  constructor(wsUrl?: string, authToken?: string, authMode?: AuthMode, clientId?: string) {
    this.wsUrl = wsUrl || `ws://${window.location.hostname}:18789`;
    this.authToken = authToken || '';
    this.authMode = authMode || 'token';
    this.clientId = clientId || import.meta.env.VITE_CLIENT_ID || 'webchat';
  }

  /** Update credentials (e.g. after login). Does not reconnect automatically. */
  setCredentials(wsUrl: string, authToken: string, authMode?: AuthMode) {
    this.wsUrl = wsUrl;
    this.authToken = authToken;
    if (authMode) this.authMode = authMode;
  }

  /** Set the device identity for signed connect handshakes. */
  setDeviceIdentity(identity: DeviceIdentity) {
    this.deviceIdentity = identity;
  }

  onStatus(fn: (s: GatewayStatus) => void) {
    this._onStatus = fn;
  }

  /** Register a callback invoked when the connect handshake is rejected by the gateway. */
  onConnectError(fn: (err: string) => void) {
    this._onConnectError = fn;
  }

  /** Register a callback invoked when the gateway mints a device token (hello-ok auth.deviceToken). */
  onDeviceToken(fn: (token: string) => void) {
    this._onDeviceToken = fn;
  }

  /** Register a callback invoked when the gateway requires device pairing approval. */
  onPairingRequired(fn: (requestId: string | null) => void) {
    this._onPairingRequired = fn;
  }

  /** The most recent device token minted by the gateway, if any. */
  get deviceToken() { return this._deviceToken; }

  /** The pending pairing request id awaiting operator approval, if known. */
  get pairingRequestId() { return this._pairingRequestId; }

  onEvent(fn: GatewayEventHandler) {
    this.eventHandlers.push(fn);
    return () => { this.eventHandlers = this.eventHandlers.filter(h => h !== fn); };
  }

  connect() {
    if (this.ws) return;
    this.autoReconnect = true;
    this.connectNonce = null;
    this.connectTs = null;
    this._onStatus('connecting');
    this.ws = new WebSocket(this.wsUrl);

    this.ws.onopen = () => { log('WS open'); };

    this.ws.onmessage = (ev) => {
      let msg: GatewayMessage;
      try { msg = JSON.parse(ev.data as string) as GatewayMessage; } catch { log('parse error', ev.data); return; }
      log('msg:', msg.type, msg.event || msg.id || '', msg.ok);

      if (msg.type === 'event') {
        if (msg.event === 'connect.challenge') {
          // Extract nonce and timestamp from the challenge payload. The
          // device proof must be signed with signedAt = challenge ts —
          // the gateway verifies the signature against the payload it
          // issued, so a local Date.now() invalidates the signature and
          // the client is silently treated as device-less.
          const payload = msg.payload as Record<string, unknown> | undefined;
          this.connectNonce = (payload && typeof payload.nonce === 'string') ? payload.nonce : null;
          this.connectTs =
            payload && typeof payload.ts === 'number' && Number.isInteger(payload.ts) && payload.ts >= 0
              ? payload.ts
              : null;
          this.handleChallenge();
        } else {
          for (const h of this.eventHandlers) h(msg.event ?? '', msg.payload ?? {});
        }
      } else if (msg.type === 'res' && msg.id) {
        const pending = this.pendingRequests.get(msg.id);
        if (pending) {
          this.pendingRequests.delete(msg.id);
          if (msg.ok) pending.resolve(msg.payload ?? {});
          else pending.reject(msg.payload ?? msg.error ?? 'unknown error');
        }
      }
    };

    this.ws.onclose = (ev) => {
      log('WS close:', ev.code, ev.reason);
      this.ws = null;
      this.connected = false;
      this._onStatus('disconnected');
      this.pendingRequests.forEach(p => p.reject(new Error('disconnected')));
      this.pendingRequests.clear();
      if (this.autoReconnect) this.scheduleReconnect();
    };

    this.ws.onerror = (e) => { log('WS error', e); };
  }

  private async handleChallenge() {
    const id = genId('connect');
    const role = 'operator';
    const scopes = ['operator.read', 'operator.write', 'operator.admin', 'operator.approvals'];
    // Sign with the challenge timestamp when one was issued (the gateway
    // verifies against it); Date.now() is only the legacy no-challenge path.
    const signedAtMs = this.connectTs ?? Date.now();
    const nonce = this.connectNonce ?? undefined;

    // Build device object if we have an identity
    let device: Record<string, unknown> | undefined;
    if (this.deviceIdentity) {
      const payload = buildDeviceAuthPayload({
        deviceId: this.deviceIdentity.id,
        clientId: this.clientId,
        clientMode: 'webchat',
        role,
        scopes,
        signedAtMs,
        token: this.authMode === 'password' ? null : (this.authToken || null),
        nonce,
      });
      const signature = await signPayload(this.deviceIdentity.keyPair.privateKey, payload);
      device = {
        id: this.deviceIdentity.id,
        publicKey: this.deviceIdentity.publicKeyRaw,
        signature,
        signedAt: signedAtMs,
        nonce,
      };
    }

    try {
      const res = await this.request(id, 'connect', {
        minProtocol: 3,
        maxProtocol: 4,
        client: { id: this.clientId, version: __APP_VERSION__, platform: 'web', mode: 'webchat' },
        role,
        scopes,
        caps: [],
        commands: [],
        permissions: {},
        auth: this.authMode === 'password' ? { password: this.authToken } : { token: this.authToken },
        device,
        locale: (typeof navigator !== 'undefined' ? navigator.language : undefined) || 'en',
        userAgent: `pinchchat/${__APP_VERSION__}`,
      });
      log('connected!', res);
      this.connected = true;
      this.reconnectAttempts = 0;
      this._pairingRequestId = null;
      // The hello-ok payload may mint a device token (auth.deviceToken) —
      // capture it so callers can persist it for future connects.
      const auth = res?.auth as Record<string, unknown> | undefined;
      const issuedToken =
        (typeof auth?.deviceToken === 'string' && auth.deviceToken ? auth.deviceToken : null) ??
        (typeof res?.deviceToken === 'string' && res.deviceToken ? res.deviceToken : null);
      if (issuedToken) {
        this._deviceToken = issuedToken;
        this._onDeviceToken(issuedToken);
      }
      this._onStatus('connected');
    } catch (err) {
      log('connect failed:', err);
      // Check if this is a pairing-required error (structured
      // PAIRING_REQUIRED on current gateways, legacy NOT_PAIRED).
      const errObj = err as Record<string, unknown> | undefined;
      const nestedErr = errObj?.error as Record<string, unknown> | undefined;
      const errCode = (typeof errObj?.code === 'string' ? errObj.code : null) ??
        (typeof nestedErr?.code === 'string' ? nestedErr.code : null);
      const errMessage = typeof errObj?.message === 'string' ? errObj.message : '';
      if (
        errCode === 'PAIRING_REQUIRED' ||
        errCode === 'NOT_PAIRED' ||
        errMessage.includes('NOT_PAIRED') ||
        errMessage.includes('PAIRING_REQUIRED')
      ) {
        const requestId = extractPairingRequestId(errObj) ?? extractPairingRequestId(nestedErr);
        log('device pairing required — awaiting approval', requestId ?? '');
        this._pairingRequestId = requestId;
        this._onPairingRequired(requestId);
        this._onStatus('pairing');
        // Keep connection open and auto-reconnect; gateway may close us
        return;
      }
      // Extract a human-readable error message from the gateway rejection payload
      const errPayload = err as Record<string, unknown> | null | undefined;
      const gatewayMsg =
        (typeof errPayload?.errorMessage === 'string' && errPayload.errorMessage) ||
        (typeof errPayload?.message === 'string' && errPayload.message) ||
        (typeof err === 'string' ? err : null);
      this._onConnectError(gatewayMsg ?? 'unknown error');
      this.autoReconnect = false;
      this.disconnect();
    }
  }

  private scheduleReconnect() {
    if (this.reconnectTimer) return;
    const base = Math.min(1000 * Math.pow(2, this.reconnectAttempts), 30000);
    const jitter = Math.random() * base * 0.3;
    const delay = base + jitter;
    this.reconnectAttempts++;
    log(`reconnecting in ${Math.round(delay)}ms (attempt ${this.reconnectAttempts})`);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  disconnect() {
    this.autoReconnect = false;
    this.reconnectAttempts = 0;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.ws) { this.ws.close(); this.ws = null; }
    this.connected = false;
    this._onStatus('disconnected');
  }

  request(id: string, method: string, params: JsonPayload): Promise<JsonPayload> {
    return new Promise((resolve, reject) => {
      if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return reject(new Error('not connected'));
      }
      this.pendingRequests.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ type: 'req', id, method, params }));
      setTimeout(() => {
        if (this.pendingRequests.has(id)) {
          this.pendingRequests.delete(id);
          reject(new Error('timeout'));
        }
      }, 30000);
    });
  }

  async send(method: string, params: JsonPayload): Promise<JsonPayload> {
    const id = genId('req');
    return this.request(id, method, params);
  }

  get isConnected() { return this.connected; }
}
