# Pod — self-host helper servers

Two tiny Node servers (built-in modules only, no dependencies) used in the
Robinson self-host deployment of Pod. They are reference copies of what runs
on the host machine; paths inside them point at that machine's layout.

## pod-server (`pod-server/server.mjs`)

Serves the built Pod client (`dist/`), serves the runtime `pod.config.json`,
and proxies websocket upgrades on `/gw` to the local OpenClaw gateway.
Runs on the host at logon (scheduled task), loopback + LAN only in the
trial; production access is via Cloudflare Tunnel + Access.

## link-proxy (`link-proxy/server.mjs`)

Single-origin door for Nango Connect flows, published as
`link.robinsonpod.com` behind the tunnel. It reverse-proxies the Nango
Connect UI (port 3009) and the Nango server (port 3003) onto one origin so
phone browsers can complete OAuth flows started from chat cards.

Hard-won rules encoded in that file — do not regress them:

1. **The Connect UI's API surface is `/connect/*`, `/integrations`,
   `/providers/*`.** All of it must reach the Nango *server*. Serving the
   SPA's `index.html` for those paths makes the UI die with a generic
   "Something went wrong" (it cannot parse HTML as JSON).
2. **`/integrations` is both a page route and an API path.** API calls
   carry an `Authorization` header; page loads do not. Route by that.
3. **All non-GET/HEAD requests go to the server** (the Nango frontend
   SDK's auth calls are POSTs; the static UI server never needs them).
4. **All websocket upgrades go to the server.** The SDK opens the OAuth
   popup empty and navigates it only after the server answers on a
   websocket; routing upgrades to the static server leaves popups blank.
5. Session links minted by third parties may lack the `apiURL` query
   param (without it the UI defaults to Nango's public cloud and rejects
   self-hosted tokens). The proxy heals such links with a 302 that
   appends `apiURL` pointing at this origin.
6. `/go` is a one-shot test hop: it redirects to a URL stored in a local
   `go.txt`, so a fresh connect link can be opened in a browser without
   the session token being typed or displayed anywhere else.
