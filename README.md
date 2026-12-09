# Pod — a family client for OpenClaw

A group of lobsters is a **pod**. Pod is a friendly, family-first web client for [OpenClaw](https://github.com/openclaw/openclaw) home agents: one installable PWA per household, one chat per person, designed so non-technical family members — including kids — can use a home AI agent safely.

> **Status:** early build (Dec 2026). Pod is a fork of [PinchChat](https://github.com/MarlBurroW/pinchchat) by Nicolas Varrot (MIT) — see [Provenance](#provenance). The chat core (streaming, sessions, attachments, exec approvals, PWA shell) comes from PinchChat; Pod adds the family layer described below.

## What Pod adds

- **Per-person instances behind edge auth** — each family member gets their own OpenClaw instance and route (`/joe`, `/anisa`, …). Identity comes from the edge (e.g. Cloudflare Access); nobody ever types a gateway token. Gateway tokens live server-side only.
- **Modes** — `full` (adults), `kid` (chat, voice, and cards only; no settings, no file browser; approvals for outbound actions route to a parent's instance), `shared` (household agent, no private accounts).
- **Cards** — agents can render tappable option/approval/agenda/file cards instead of walls of text, with plain-text fallback.
- **Push notifications** — Web Push so the agent can reach you when a long task finishes or an approval is needed.
- **Config-driven** — a household is described entirely in `pod.config.json` (see `pod.config.example.json`). No household data in code, ever.

## Architecture (deployment)

```
PWA → Cloudflare Access (per-email, per-path policy)
    → Cloudflare Tunnel → cloudflared
    → Caddy on loopback (injects the gateway token server-side)
    → one OpenClaw gateway per person (loopback ports)
```

## Provenance

Forked Dec 8, 2026 from PinchChat v1.71.4 (`MarlBurroW/pinchchat` @ `3d5a897`). PinchChat is © Nicolas Varrot, released under the MIT License; its `LICENSE` file is retained unmodified, as required. Pod is likewise MIT-licensed. PinchChat was chosen over other OpenClaw clients because it negotiates gateway protocol 4, is a small chat-first codebase (~10k LOC), and keeps auth in a single module — see `docs/eval.md` (to be added) for the full evaluation.

## Development

Standard Vite workflow:

```bash
npm install
npm run dev      # local dev server
npm run build    # production build
npm test         # vitest suite
```

Pin your OpenClaw version: Pod is developed against **OpenClaw 2026.12.4** (gateway protocol 4). Upgrade the gateway deliberately and re-run the client smoke test.
