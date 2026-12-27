/**
 * Anniversary Couple Quiz — realtime WebSocket entry point for Cloudflare Pages.
 *
 * Proxies `/api/love/ws` to the `LoveRoom` Durable Object defined in
 * `realtime/worker.js`, keeping the browser on the same origin (so the site's
 * strict `connect-src 'self'` CSP keeps working).
 *
 * Requires a Pages binding (Settings → Bindings → Durable Object):
 *   variable name: LOVE_ROOMS
 *   worker:        yume-love-rooms   class: LoveRoom
 *
 * Local development does not use this function: the Vite dev/preview server
 * proxies `/api/love/ws` to `server/realtime.mjs` instead.
 */

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 6;
const CODE_PATTERN = new RegExp(`^[${CODE_ALPHABET}]{${CODE_LENGTH}}$`);

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function generateCode() {
  const bytes = new Uint8Array(CODE_LENGTH);
  const out = [];
  while (out.length < CODE_LENGTH) {
    crypto.getRandomValues(bytes);
    for (const byte of bytes) {
      if (byte < 248 && out.length < CODE_LENGTH) out.push(CODE_ALPHABET[byte % CODE_ALPHABET.length]);
    }
  }
  return out.join('');
}

export async function onRequest({ request, env }) {
  if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
    return json({ ok: false, error: 'upgrade-required' }, 426);
  }

  const rooms = env.LOVE_ROOMS;
  if (!rooms || typeof rooms.idFromName !== 'function') {
    return json({ ok: false, error: 'realtime-not-configured' }, 503);
  }

  const url = new URL(request.url);
  const mode = url.searchParams.get('mode') || 'join';
  if (!['create', 'join', 'resume'].includes(mode)) {
    return json({ ok: false, error: 'bad-mode' }, 400);
  }

  let code = String(url.searchParams.get('code') || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, CODE_LENGTH);

  if (mode === 'create') code = generateCode();
  if (!CODE_PATTERN.test(code)) return json({ ok: false, error: 'bad-code' }, 400);

  url.searchParams.set('code', code);
  url.searchParams.set('mode', mode);

  const id = rooms.idFromName(code);
  const stub = rooms.get(id);
  return stub.fetch(new Request(url.toString(), request));
}
