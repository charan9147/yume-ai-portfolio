/**
 * Anniversary Couple Quiz — admin API (Cloudflare Pages Function).
 *
 *   GET    /api/love/admin/rooms          list every room + every revealed round
 *   DELETE /api/love/admin/rooms?code=XX  hide one room from the admin index
 *
 * Protected by the `LOVE_ADMIN_KEY` secret (Authorization: Bearer <key> or
 * x-admin-key). Reads come from the global `LoveAdmin` Durable Object through
 * the `LOVE_ADMIN` binding; the key is never shipped to the browser bundle.
 */

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function safeEqual(a, b) {
  const left = String(a ?? '');
  const right = String(b ?? '');
  if (!left || left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i += 1) diff |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return diff === 0;
}

function readKey(request) {
  const header = request.headers.get('authorization') || '';
  const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
  return bearer || (request.headers.get('x-admin-key') || '').trim();
}

export async function onRequest({ request, env }) {
  const expected = env.LOVE_ADMIN_KEY;
  if (!expected) return json({ ok: false, error: 'admin-not-configured' }, 503);

  if (!safeEqual(readKey(request), expected)) {
    return json({ ok: false, error: 'unauthorized' }, 401);
  }

  const admin = env.LOVE_ADMIN;
  if (!admin || typeof admin.idFromName !== 'function') {
    return json({ ok: false, error: 'admin-index-not-configured' }, 503);
  }

  const url = new URL(request.url);
  const stub = admin.get(admin.idFromName('global'));

  if (request.method === 'GET') {
    const upstream = await stub.fetch('https://love-admin.internal/list', { method: 'GET' });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  if (request.method === 'DELETE') {
    const code = url.searchParams.get('code') || '';
    const upstream = await stub.fetch('https://love-admin.internal/delete', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code }),
    });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
    });
  }

  return json({ ok: false, error: 'method-not-allowed' }, 405);
}
