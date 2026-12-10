import { useState, useEffect, useCallback, useRef, lazy, Suspense } from 'react';
import { useGateway } from './hooks/useGateway';
import { useSecondarySession } from './hooks/useSecondarySession';
import { useExecApprovals } from './hooks/useExecApprovals';
import { ExecApprovalModal } from './components/ExecApprovalModal';
import { useNotifications, setBaseTitle } from './hooks/useNotifications';
import { Header } from './components/Header';
import { Sidebar } from './components/Sidebar';
import { LoginScreen } from './components/LoginScreen';
import { ConnectionBanner } from './components/ConnectionBanner';
import { KeyboardShortcuts } from './components/KeyboardShortcuts';
import { Toast } from './components/Toast';
import { ToolCollapseProvider } from './contexts/ToolCollapseContext';
import { sessionDisplayName, extractAgentIdFromKey, formatAgentId } from './lib/sessionName';
import { resolveGatewayUrl } from './lib/podConfig';
import { resolveConnectionAuth, type Connection } from './lib/connections';
import { X } from 'lucide-react';
import { useT } from './hooks/useLocale';
import { useSwipeSidebar } from './hooks/useSwipeSidebar';
import { useSessionDeepLink } from './hooks/useSessionDeepLink';

const Chat = lazy(() => import('./components/Chat').then(m => ({ default: m.Chat })));

/** Shown instead of the login form on Pod routes: no credentials to enter. */
function PodGate({ displayName, householdName, error, isConnecting, onRetry, pairing, pairingRequestId }: {
  displayName: string;
  householdName?: string;
  error: string | null;
  isConnecting: boolean;
  onRetry?: () => void;
  /** The gateway is waiting for an operator to approve this device's pairing request. */
  pairing?: boolean;
  pairingRequestId?: string | null;
}) {
  return (
    <div className="h-dvh flex items-center justify-center bg-[var(--pc-bg-base)] text-pc-text px-6">
      <div className="max-w-sm w-full text-center space-y-4">
        <img src="/logo.png" alt="Pod" className="h-16 w-16 rounded-2xl mx-auto" />
        <h1 className="text-xl font-semibold">{displayName}</h1>
        {householdName && <p className="text-sm text-pc-text-muted">{householdName}</p>}
        {pairing ? (
          <>
            <p className="text-sm font-medium text-amber-300">Pairing approval needed</p>
            <p className="text-sm text-pc-text-muted">
              This device asked the gateway for access and is waiting for an operator to
              approve the pairing request. Once approved, this screen connects on its own.
            </p>
            {pairingRequestId ? (
              <p className="text-sm text-pc-text-muted">
                Approve it from the gateway host with:
                <code className="mt-2 block rounded-xl border border-pc-border bg-[var(--pc-bg-surface)] px-3 py-2 font-mono text-xs text-pc-text break-all">
                  openclaw devices approve {pairingRequestId}
                </code>
              </p>
            ) : (
              <p className="text-sm text-pc-text-muted">
                Approve it from the gateway host with{' '}
                <code className="font-mono text-xs text-pc-text">openclaw devices approve</code>{' '}
                and the pending request id.
              </p>
            )}
          </>
        ) : error ? (
          <>
            <p className="text-sm text-red-400">{error}</p>
            {onRetry ? (
              <button
                onClick={onRetry}
                disabled={isConnecting}
                className="px-4 py-2 rounded-xl bg-pc-accent text-white text-sm font-medium disabled:opacity-50"
              >
                {isConnecting ? 'Connecting…' : 'Try again'}
              </button>
            ) : (
              <p className="text-sm text-pc-text-muted">
                This instance hasn't been fully set up yet — ask your household admin.
              </p>
            )}
          </>
        ) : (
          <p className="text-sm text-pc-text-muted animate-pulse">
            {isConnecting ? 'Connecting…' : 'One moment…'}
          </p>
        )}
      </div>
    </div>
  );
}

const SPLIT_WIDTH_KEY = 'pinchchat-split-width';
const MIN_SPLIT = 250;

function getSavedSplitRatio(): number {
  try {
    const v = localStorage.getItem(SPLIT_WIDTH_KEY);
    if (v) { const n = Number(v); if (n >= 20 && n <= 80) return n; }
  } catch { /* noop */ }
  return 50;
}

export default function App() {
  const {
    status, messages, sessions, agents, activeSession, isGenerating, isLoadingHistory,
    sendMessage, abort, switchSession, deleteSession, createNewSession, createSessionForAgent,
    authenticated, login, logout, connectError, isConnecting, agentIdentity, podInstance, pairingRequestId,
    getClient, addEventListener, isSessionsLoaded,
  } = useGateway();
  const [splitSession, setSplitSession] = useState<string | null>(null);
  const [splitRatio, setSplitRatio] = useState(getSavedSplitRatio);
  const [splitDragging, setSplitDragging] = useState(false);
  const splitContainerRef = useRef<HTMLDivElement>(null);
  const splitRatioRef = useRef(splitRatio);
  const secondary = useSecondarySession(getClient, addEventListener, splitSession);
  const { currentApproval, pendingApprovals, resolve: resolveApproval } = useExecApprovals(getClient, addEventListener, status);
  const t = useT();
  const resolveAgentDisplayName = useCallback((sessionKey: string | null | undefined): string | undefined => {
    if (!sessionKey) return agentIdentity?.name;
    const session = sessions.find((s) => s.key === sessionKey);
    const sessionAgentId = session?.agentId || extractAgentIdFromKey(sessionKey);
    const connectedAgentId = agentIdentity?.agentId;

    // agent.identity.get is gateway-level (typically main agent), not per-session.
    // For sub-agent sessions, prefer the session agent id to avoid showing the main agent name.
    if (sessionAgentId && connectedAgentId && sessionAgentId !== connectedAgentId) {
      return formatAgentId(sessionAgentId) || sessionAgentId;
    }
    return agentIdentity?.name || (sessionAgentId && formatAgentId(sessionAgentId)) || sessionAgentId;
  }, [agentIdentity?.name, agentIdentity?.agentId, sessions]);
  const handleSplit = useCallback((key: string) => {
    setSplitSession(prev => prev === key ? null : key);
  }, []);

  const handleConnectionConnect = useCallback((connection: Connection) => {
    const auth = resolveConnectionAuth(connection);
    login(connection.url, auth.token, auth.authMode, connection.clientId, connection.id);
  }, [login]);

  const handleCompact = useCallback(async (key: string): Promise<boolean> => {
    const client = getClient();
    if (!client) return false;
    try {
      const res = await client.send('sessions.compact', { key });
      // Reload history after compaction to reflect new state
      if (res?.compacted) {
        switchSession(key);
      }
      return !!res?.compacted;
    } catch {
      return false;
    }
  }, [getClient, switchSession]);

  const handleRename = useCallback(async (key: string, label: string): Promise<boolean> => {
    const client = getClient();
    if (!client) return false;
    try {
      await client.send('sessions.patch', { key, label });
      return true;
    } catch {
      return false;
    }
  }, [getClient]);

  // Split pane drag
  useEffect(() => {
    if (!splitDragging) return;
    const onMove = (e: MouseEvent) => {
      const container = splitContainerRef.current;
      if (!container) return;
      const rect = container.getBoundingClientRect();
      const total = rect.width;
      if (total < MIN_SPLIT * 2) return;
      const x = e.clientX - rect.left;
      const pct = Math.max(20, Math.min(80, (x / total) * 100));
      setSplitRatio(pct);
      splitRatioRef.current = pct;
    };
    const onUp = () => {
      setSplitDragging(false);
      localStorage.setItem(SPLIT_WIDTH_KEY, String(Math.round(splitRatioRef.current)));
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    return () => { document.removeEventListener('mousemove', onMove); document.removeEventListener('mouseup', onUp); };
  }, [splitDragging, splitRatio]);

  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  useSwipeSidebar(sidebarOpen, () => setSidebarOpen(true), () => setSidebarOpen(false));

  const [toast, setToast] = useState<{ message: string; type: 'success' | 'warning'; leaving?: boolean } | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastLeaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const showToast = useCallback((options: { message: string; type: 'success' | 'warning' }) => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (toastLeaveTimerRef.current) clearTimeout(toastLeaveTimerRef.current);
    setToast(options);
    toastLeaveTimerRef.current = setTimeout(() => setToast(prev => prev ? { ...prev, leaving: true } : null), 1700);
    toastTimerRef.current = setTimeout(() => setToast(null), 2000);
  }, []);

  useEffect(() => () => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    if (toastLeaveTimerRef.current) clearTimeout(toastLeaveTimerRef.current);
  }, []);

  useSessionDeepLink({
    sessions,
    authenticated,
    isSessionsLoaded,
    switchSession,
    onNotFound: useCallback(() => showToast({ message: t('session.notFound'), type: 'warning' }), [showToast, t]),
  });

  const { notify, soundEnabled, toggleSound } = useNotifications();
  const prevMessageCountRef = useRef(messages.length);

  // Notify on new assistant messages when tab is not focused
  useEffect(() => {
    const prevCount = prevMessageCountRef.current;
    prevMessageCountRef.current = messages.length;
    if (messages.length > prevCount) {
      const last = messages[messages.length - 1];
      if (last && last.role === 'assistant' && !last.isStreaming) {
        const preview = last.content?.slice(0, 100) || 'New message';
        notify('Pod', preview);
      }
    }
  }, [messages, notify]);

  // Update document title with active session label
  useEffect(() => {
    const session = sessions.find(s => s.key === activeSession);
    setBaseTitle(session?.label || session?.key);
    return () => setBaseTitle(undefined);
  }, [activeSession, sessions]);

  // Keyboard shortcuts: Escape, ?, Alt+↑/↓ for session navigation
  const handleKeyDown = useCallback((e: KeyboardEvent) => {
    if (e.key === 'Escape' && sidebarOpen) {
      setSidebarOpen(false);
    }
    // Open shortcuts help with ? (only when not typing in an input)
    if (e.key === '?' && !shortcutsOpen) {
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable) return;
      e.preventDefault();
      setShortcutsOpen(true);
    }
    // Alt+↑ / Alt+↓ — switch to previous/next session
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      if (sessions.length < 2) return;
      const idx = sessions.findIndex(s => s.key === activeSession);
      if (idx === -1) return;
      const next = e.key === 'ArrowUp'
        ? (idx - 1 + sessions.length) % sessions.length
        : (idx + 1) % sessions.length;
      switchSession(sessions[next].key);
    }
  }, [sidebarOpen, shortcutsOpen, sessions, activeSession, switchSession]);

  useEffect(() => {
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Still checking stored credentials
  if (authenticated === null) {
    return (
      <div className="h-dvh flex items-center justify-center bg-[var(--pc-bg-base)] text-pc-text-muted">
        <div className="animate-pulse text-sm">Connecting…</div>
      </div>
    );
  }

  // Pod route waiting on pairing approval: keep the person on the gate
  // screen with the approval instructions instead of dropping them into
  // a chat UI that cannot load anything yet.
  if (podInstance && status === 'pairing') {
    return (
      <PodGate
        displayName={podInstance.instance.displayName}
        householdName={podInstance.config.household?.name}
        error={null}
        isConnecting={false}
        pairing
        pairingRequestId={pairingRequestId}
      />
    );
  }

  // Not authenticated — Pod deployments get a friendly gate (the edge has
  // already authenticated the person; there is no token for them to type),
  // everyone else gets the classic login screen.
  if (!authenticated) {
    if (podInstance) {
      const gw = podInstance.instance.gateway;
      return (
        <PodGate
          displayName={podInstance.instance.displayName}
          householdName={podInstance.config.household?.name}
          error={connectError}
          isConnecting={isConnecting}
          onRetry={gw ? () => login(resolveGatewayUrl(gw), gw.token) : undefined}
        />
      );
    }
    return <LoginScreen onConnect={login} error={connectError} isConnecting={isConnecting} />;
  }

  return (
    <ToolCollapseProvider>
    <div className="h-dvh flex overflow-x-hidden bg-[var(--pc-bg-base)] text-pc-text bg-[radial-gradient(ellipse_at_top,rgba(255,255,255,0.02),transparent_50%),radial_gradient(ellipse_at_bottom_right,rgba(46,125,110,0.05),transparent_50%)]" role="application" aria-label="Pod">
      <a href="#chat-input" className="sr-only focus:not-sr-only focus:absolute focus:z-[100] focus:top-2 focus:left-2 focus:px-4 focus:py-2 focus:rounded-xl focus:bg-pc-accent focus:text-white focus:text-sm focus:font-medium">{t('app.skipToChat')}</a>
      <Sidebar
        sessions={sessions}
        agents={agents}
        activeSession={activeSession}
        onSwitch={switchSession}
        onDelete={deleteSession}
        onSplit={handleSplit}
        splitSession={splitSession}
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        onRename={handleRename}
        onNewSession={createNewSession}
        onNewSessionForAgent={createSessionForAgent}
        onToast={showToast}
      />
      <div ref={splitContainerRef} className="flex-1 flex min-w-0" aria-hidden={sidebarOpen ? true : undefined}>
        {/* Primary pane */}
        <main className="flex flex-col min-w-0" style={splitSession ? { width: `${splitRatio}%` } : { flex: 1 }} aria-label={t('app.mainChat')}>
          <Header status={status} sessionKey={activeSession} onToggleSidebar={() => setSidebarOpen(!sidebarOpen)} activeSessionData={sessions.find(s => s.key === activeSession)} onLogout={logout} soundEnabled={soundEnabled} onToggleSound={toggleSound} messages={messages} agentAvatarUrl={agentIdentity?.avatar} agentName={resolveAgentDisplayName(activeSession)} onCompact={handleCompact} connections={{ status, isConnecting, connectError, pairingRequestId, onConnect: handleConnectionConnect }} />
          <ConnectionBanner status={status} />
          <Suspense fallback={<div className="flex-1 flex items-center justify-center text-pc-text-muted"><div className="animate-pulse text-sm">Loading…</div></div>}>
            <Chat messages={messages} isGenerating={isGenerating} isLoadingHistory={isLoadingHistory} status={status} sessionKey={activeSession} onSend={sendMessage} onNewSession={createNewSession} onAbort={abort} agentAvatarUrl={agentIdentity?.avatar} agentName={resolveAgentDisplayName(activeSession)} />
          </Suspense>
        </main>
        {/* Split divider + secondary pane */}
        {splitSession && (
          <>
            <div
              className={`w-1 cursor-col-resize flex-shrink-0 transition-colors ${splitDragging ? 'bg-pc-accent/60' : 'bg-pc-border hover:bg-pc-accent/40'}`}
              onMouseDown={() => setSplitDragging(true)}
              role="separator"
              aria-orientation="vertical"
            />
            <section className="flex flex-col min-w-0" style={{ width: `${100 - splitRatio}%` }} aria-label={t('app.splitPane')}>
              {/* Secondary header */}
              <div className="flex items-center gap-2 px-3 py-2 border-b border-pc-border bg-[var(--pc-bg-surface)]">
                <span className="text-sm font-medium text-pc-text truncate flex-1">
                  {(() => { const s = sessions.find(s => s.key === splitSession); return s ? sessionDisplayName(s) : splitSession; })()}
                </span>
                <button
                  onClick={() => setSplitSession(null)}
                  className="p-1 rounded-lg text-pc-text-muted hover:text-pc-text hover:bg-[var(--pc-hover)] transition-colors"
                  title={t('split.close')}
                  aria-label={t('split.close')}
                >
                  <X size={14} />
                </button>
              </div>
              <Suspense fallback={<div className="flex-1 flex items-center justify-center text-pc-text-muted"><div className="animate-pulse text-sm">Loading…</div></div>}>
                <Chat messages={secondary.messages} isGenerating={secondary.isGenerating} isLoadingHistory={secondary.isLoadingHistory} status={status} sessionKey={splitSession} onSend={secondary.sendMessage} onNewSession={createNewSession} onAbort={secondary.abort} agentAvatarUrl={agentIdentity?.avatar} agentName={resolveAgentDisplayName(splitSession)} />
              </Suspense>
            </section>
          </>
        )}
      </div>
      <KeyboardShortcuts open={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
      {currentApproval && (
        <ExecApprovalModal
          approval={currentApproval}
          queueSize={pendingApprovals.length}
          onResolve={resolveApproval}
        />
      )}
    </div>
    {toast && <Toast message={toast.message} type={toast.type} leaving={toast.leaving} />}
    </ToolCollapseProvider>
  );
}
