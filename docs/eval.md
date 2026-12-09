# Pod — Fork-Candidate Evaluation: PinchChat vs ClawWork

Evaluated Dec 8, 2026 · Method: shallow clones into `eval/`, **static reading and file stats only — no code was run, built, or installed.** Repo health data from the GitHub repo pages (fetched Dec 8, 2026) and clawdocs.org ecosystem notes (checked Oct 18, 2026).

**Attribution note:** the task brief named PinchChat's author as "Mario Avolio." That could not be verified — no connection between that name and PinchChat was found. The repo is `github.com/MarlBurroW/pinchchat`; `package.json` and `LICENSE` name the author as **Nicolas Varrot**. ClawWork verified as briefed: `github.com/clawwork-ai/ClawWork`.

**Protocol context (decisive):** OpenClaw gateways since **2026.5.19 require gateway protocol 4** for operator/UI clients; protocol 3 remains only for node-role devices (clawdocs.org, "WebClaw Web Client" guide — WebClaw died on exactly this). Pod pins **OpenClaw 2026.12.4**, so a fork candidate must speak protocol 4 today.

---

## PinchChat — `MarlBurroW/pinchchat`

| Fact | Evidence |
|---|---|
| License | **MIT** — `pinchchat/LICENSE`, `package.json` (`"license": "MIT"`) |
| Health | 188★, 40 forks, 455 commits, **120 releases**; created 2026-02-11; latest release **v1.71.4 (2026-06-14)**, last push **2026-06-18** — i.e. very active Feb–Jun 2026, then **dormant ~6 months** |
| Stack / size | React 19 + Vite 7 + Tailwind 4, single package. 152 files total; **`src/` ≈ 10,371 LOC** (TS/TSX excl. tests); **11 runtime deps**; 30+ vitest test files |
| Architecture | Pure client-side SPA (Docker image is just nginx serving static files, `pinchchat/Dockerfile` + `nginx.conf`). Browser connects **directly** to the gateway WebSocket — no server/proxy component |
| Auth location | URL + token (or password) typed into `src/components/LoginScreen.tsx`, stored as one localStorage key in `src/lib/credentials.ts`, consumed by `src/lib/gateway.ts` (`GatewayClient`) via `src/hooks/useGateway.ts`. **Auth touchpoints: 4 source files** |
| Protocol | `src/lib/gateway.ts` `handleChallenge()`: answers `connect.challenge`, signs a device payload (`src/lib/deviceIdentity.ts`), sends `connect` with **`minProtocol: 3, maxProtocol: 4`** — negotiates protocol 4 ✅. Methods used: `connect`, `chat.send` (with attachments), `chat.history`, `chat.abort` (`src/hooks/useGateway.ts:438`), `sessions.list`. `CHANGELOG.md` v1.71.4 shows a past drift fix (widened 3–3 → 3–4 for OpenClaw 2026.6.1 gateways) — protocol maintenance happened while active; dormancy is the drift risk now |
| Scopes | Requests `operator.read/write/admin/approvals` — one array literal in `gateway.ts` `handleChallenge()` |
| P0 coverage | Streaming ✓ token-by-token · Markdown ✓ react-markdown + GFM + syntax highlight (`src/components/LazyMarkdown.tsx`) · Stop ✓ `chat.abort` · Thinking indicator ✓ (`ThinkingIndicator.tsx`, `ThinkingBlock.tsx`) · Reconnect ✓ exponential backoff in `gateway.ts` · Attachments up ✓ (`ChatInput.tsx`: file picker, paste, drag-drop, image compression) · Attachments down: images inline ✓ (`ImageBlock.tsx`, lightbox); generic agent **file cards ✗** · Session list ✓ (`Sidebar.tsx`, incl. split view) · PWA ✓ real manifest (`public/manifest.json`, standalone + maskable icons) + service worker (`public/sw.js`) — **but the SW is cache-only: no `push` handler, no PushManager anywhere → Web Push ✗** (notifications are in-page `Notification` API + sound, `src/hooks/useNotifications.ts`) · Approval cards **partial**: `ExecApprovalModal.tsx` + `useExecApprovals.ts` handle gateway exec-approval events with approve/deny — the pattern exists, but there is **no generic options/card renderer** (no hal-card parser) · QR onboarding ✗ (manual URL+token login — the anti-family flow Pod's edge-auth design replaces anyway) · Voice ✗ |
| Kid-mode feasibility | **Medium.** `src/App.tsx` is a single-view app (login gate → Sidebar + Header + Chat; no router), so surfaces are discrete components a `mode` flag can gate. Work items: hide `SettingsModal`, filter cron/sub-agent sessions out of `Sidebar`, hide `ToolCall.tsx`/`ThinkingBlock.tsx` rendering, drop `operator.admin` from the scopes literal. Nothing structural blocks it |

## ClawWork — `clawwork-ai/ClawWork`

| Fact | Evidence |
|---|---|
| License | **Apache-2.0** — `clawwork/LICENSE` |
| Health | 537★, 71 forks, 440 commits, 28 releases; created 2026-03-12; latest release **0.0.18 (2026-11-25)** — **actively maintained**, healthier repo than PinchChat by every activity metric |
| Stack / size | pnpm monorepo, **618 files / ~73k LOC**. The product is an **Electron desktop app** (`packages/desktop` ≈ 33k LOC, SQLite/Drizzle); the PWA (`packages/pwa` ≈ 4.6k LOC) shares `packages/core` (≈4.8k) + `packages/shared` (≈1.4k) — relevant slice ≈ 10.8k LOC but layered through ports/stores designed for desktop parity (`clawwork/AGENTS.md`: "Product: OpenClaw desktop client") |
| Architecture | PWA connects directly via WS (`packages/pwa/src/gateway/client.ts`, `BrowserGatewayClient`) but through core ports (`packages/core/src/ports/gateway-transport.ts`). **Multi-gateway registry** (`client-registry.ts`); gateways incl. token/password/pairingCode persisted in **IndexedDB** (`packages/pwa/src/persistence/db.ts`). Auth touchpoints: **≥7 files in the PWA alone** (`gateway/auth.ts`, `gateway/client.ts`, `gateway/client-registry.ts`, `gateway/device-identity.ts`, `hooks/useGatewayBootstrap.ts`, `persistence/db.ts`, `platform/gateway-adapter.ts`, `views/PairingView.tsx`) plus core ports and the desktop main process |
| Protocol | ⛔ **`minProtocol: 3, maxProtocol: 3`** hard-pinned (`packages/pwa/src/gateway/client.ts:402-403`); device payload is a **`v3`** signed string (`packages/pwa/src/gateway/auth.ts`). Against 2026.12.4's protocol-4 requirement this **cannot complete the handshake as-is** — the same failure that killed WebClaw. Fixing it means protocol surgery in the signed-payload format, not a config change |
| Product model | **Task-first operator workspace**, not chat: session keys are `agent:main:clawwork:task:<taskId>` (`clawwork/AGENTS.md`), three-panel UI, Teams/TeamsHub, artifacts, cost dashboards, gateway debug log (`GatewayDebugLog.tsx`) |
| P0 coverage | Streaming ✓ · Markdown ✓ · Stop ✓ (`chat.abort`, 7 files) · Attachments ✓ (images, `@`-file refs) · PWA ✓ (vite-plugin-pwa, generated manifest + SW with update flow, `packages/pwa/vite.config.ts`) · Push ✗ (no PushManager) · Approval prompts ✓ (exec approvals) · Generic cards ✗ · **QR pairing onboarding ✓** (`QrScanner.tsx`, `PairingView.tsx`, `lib/qr-decode.ts`) — the one P0-adjacent feature PinchChat lacks · Voice: desktop whisper.cpp only |
| Kid-mode feasibility | **Hard.** The operator surfaces *are* the product: multi-gateway settings, debug log, task/team management, global zustand stores. "Chat only" means gutting the app's core, and its session model (tasks) doesn't map to a kid's single chat |

---

## Scorecard (1–5, 5 = best for Pod)

| Criterion | PinchChat | ClawWork | Evidence (one line) |
|---|---|---|---|
| Protocol compat vs 2026.12.4 | **4** | **1** | Pinch negotiates 3–4 (`src/lib/gateway.ts`); ClawWork hard-pins 3–3 (`client.ts:402-403`) vs a protocol-4 gateway |
| Mobile UX potential | **4** | **3** | Pinch is chat-first with installable PWA + swipe sidebar; ClawWork PWA is a dense 3-panel operator workspace (QR pairing is its one UX plus) |
| License | **5** | **4** | MIT (matches Pod's planned MIT) vs Apache-2.0 (fine, but NOTICE/attribution chores in a fork) |
| Repo health | **3** | **5** | Pinch: 188★, dormant since 2026-06-18 · ClawWork: 537★, release 2026-11-25 |
| Codebase size / ownability | **5** | **2** | Pinch: ~10.4k LOC, 11 deps, 1 package, big test suite · ClawWork: ~73k LOC monorepo, desktop-first |
| Single-user assumption depth (5 = shallowest) | **4** | **2** | Pinch auth = 4 files, 1 storage key, scopes = 1 literal · ClawWork auth/tenancy (gateways, not people) spans 7+ PWA files + core ports + desktop |
| **Total** | **25** | **17** | |

## Features missing from BOTH (Pod builds these regardless of fork choice)

Web Push end-to-end (P0 #5), the hal-card renderer (options/approval/agenda/file cards, P0 #4's general form), voice messages (P0 #6), and per-person edge-auth onboarding (Pod's architecture replaces in-app login entirely). These don't differentiate the candidates — the differentiators are protocol, size, and auth depth.

## Recommendation: **Fork PinchChat**

1. **It's the only candidate that can talk to the pinned gateway.** PinchChat negotiates protocol 4; ClawWork's PWA hard-pins protocol 3 in both its connect frame and its signed device payload — a handshake-level blocker against OpenClaw 2026.12.4 that requires protocol surgery before any family feature work could even start.
2. **Size and product fit.** PinchChat is a ~10k-LOC, single-package, chat-first React app with a real test suite — ownable by a two-person (Joe + agent) maintenance effort. ClawWork is a 73k-LOC desktop-first monorepo whose core concept (task workspaces) actively fights Pod's per-person chat model; forking it means adopting Electron/SQLite/team machinery Pod will never use.
3. **Pod's deltas land in few, known places.** Auth unwinds through 4 files and one localStorage key (swap typed-token login for Pod's per-route provisioned credential); kid mode is a scopes literal plus gating discrete components; and `ExecApprovalModal` already proves the approval-card interaction pattern Pod's safety model needs.

**Accepted risk:** PinchChat has been dormant since June 2026. Forking means Pod owns protocol-drift maintenance — mitigated by the spec's existing rule (pin the OpenClaw version, upgrade deliberately, re-run a client smoke test) and by the client's small size. If OpenClaw moves to protocol 5, the fix surface is essentially one file (`src/lib/gateway.ts`) plus `deviceIdentity.ts`.

**Not recommended:** forking ClawWork (protocol blocker + product mismatch) or building fresh (PinchChat's chat core — streaming, sessions, attachments, approvals, PWA shell — is exactly the C1 scope, already written and tested; fresh build re-pays that cost for no gain).
