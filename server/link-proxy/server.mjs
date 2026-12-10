// link.robinsonpod.com — same-origin door for Nango Connect.
//
// One public origin that serves the Nango Connect UI and forwards its API
// calls to the Nango server, so a phone browser never makes a cross-origin
// request (which the Cloudflare Access gate breaks). Node built-ins only.
//
//   /connect/*, /oauth/*, /api/*   -> Nango server    127.0.0.1:3003
//   everything else                -> Nango Connect UI 127.0.0.1:3009
import http from 'node:http';
import fs from 'node:fs';

const PORT = 18910;
const LOG = 'S:\\Agents\\link-proxy\\requests.log';

function logLine(req, status) {
  try {
    const url = (req.url || '').replace(/session_token=[^&]+/g, 'session_token=REDACTED');
    const ua = (req.headers['user-agent'] || '').slice(0, 60);
    fs.appendFileSync(LOG, `${new Date().toISOString()} ${req.method} ${url} -> ${status} ua=${ua}\n`);
  } catch {
    /* logging must never break proxying */
  }
}
const SERVER = { host: '127.0.0.1', port: 3003 };
const CONNECT_UI = { host: '127.0.0.1', port: 3009 };
// The Connect UI's full API surface is: /connect/*, /integrations,
// /providers/*. The page route /integrations collides with the API path of
// the same name: API calls carry an Authorization header, page loads don't.
const API_PREFIXES = ['/connect/', '/oauth/', '/api/', '/providers/'];

function targetFor(urlPath, req) {
  // The static UI server never needs non-GET requests; the Nango frontend
  // SDK's auth calls (POST etc.) always belong to the server.
  if (req && req.method && req.method !== 'GET' && req.method !== 'HEAD') return SERVER;
  if (API_PREFIXES.some((p) => urlPath.startsWith(p))) return SERVER;
  if (
    (urlPath === '/integrations' || urlPath.startsWith('/integrations?') || urlPath.startsWith('/integrations/')) &&
    req?.headers?.authorization
  ) {
    return SERVER;
  }
  return CONNECT_UI;
}

const PUBLIC_BASE = 'https://link.robinsonpod.com';

function proxy(req, res) {
  // One-shot test hop: /go redirects to the URL stored in go.txt (written by
  // an on-box script) so a fresh connect link can be opened without the
  // session token ever being typed or displayed elsewhere.
  if (req.method === 'GET' && (req.url || '') === '/go') {
    try {
      const target = fs.readFileSync('S:\\Agents\\link-proxy\\go.txt', 'utf8').trim();
      logLine(req, '302-go');
      res.writeHead(302, { location: target });
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('no go target');
    }
    res.end();
    return;
  }
  // Self-heal connect links at the door: the Connect UI only talks to this
  // deployment when the page URL carries ?apiURL=<public base>; links minted
  // without it (older cards, other generators) default to Nango's cloud and
  // fail as "expired". Redirect once to the same URL with apiURL appended.
  const rawUrl = req.url || '/';
  if (
    req.method === 'GET' &&
    rawUrl.startsWith('/?') &&
    rawUrl.includes('session_token=') &&
    !rawUrl.includes('apiURL=')
  ) {
    const healed = `${PUBLIC_BASE}/?${rawUrl.slice(2)}&apiURL=${encodeURIComponent(PUBLIC_BASE)}`;
    logLine(req, '302-heal');
    res.writeHead(302, { location: healed });
    res.end();
    return;
  }
  const target = targetFor(rawUrl, req);
  const headers = { ...req.headers, host: `${target.host}:${target.port}` };
  const upstream = http.request(
    { host: target.host, port: target.port, method: req.method, path: req.url, headers },
    (up) => {
      logLine(req, up.statusCode || 502);
      res.writeHead(up.statusCode || 502, up.headers);
      up.pipe(res);
    }
  );
  upstream.on('error', (err) => {
    logLine(req, `ERR ${err.message}`);
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
    res.end(`link-proxy upstream error: ${err.message}`);
  });
  req.pipe(upstream);
}

const server = http.createServer(proxy);

server.on('upgrade', (req, socket, head) => {
  // ALL websocket upgrades belong to the Nango server: the frontend SDK
  // opens a WS to coordinate the OAuth popup — the popup is navigated to
  // the provider only after the server answers on the socket. The static
  // UI server has no websocket support; routing upgrades there leaves
  // popups sitting on about:blank forever (root-caused Dec 9, 2026).
  const target = SERVER;
  const upstream = http.request({
    host: target.host,
    port: target.port,
    method: req.method,
    path: req.url,
    headers: { ...req.headers, host: `${target.host}:${target.port}` },
  });
  upstream.on('upgrade', (upRes, upSocket, upHead) => {
    socket.write(
      `HTTP/1.1 101 Switching Protocols\r\n` +
        Object.entries(upRes.headers)
          .map(([k, v]) => `${k}: ${v}`)
          .join('\r\n') +
        '\r\n\r\n'
    );
    if (upHead && upHead.length) upSocket.unshift(upHead);
    upSocket.pipe(socket);
    socket.pipe(upSocket);
  });
  upstream.on('error', () => socket.destroy());
  upstream.end(head && head.length ? head : undefined);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`link-proxy listening on 127.0.0.1:${PORT}`);
});
