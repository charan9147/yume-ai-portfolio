/**
 * Anniversary Couple Quiz — Cloudflare Worker + Durable Object.
 *
 * One Durable Object instance per room code. The DO owns the authoritative
 * room state (persisted in Durable Object storage), speaks the same JSON
 * protocol as the local Node server in `server/realtime.mjs`, and uses the
 * WebSocket Hibernation API so idle rooms cost nothing while both partners
 * stay connected.
 *
 * Deploy:  cd realtime && npx wrangler deploy
 * Bind:    Pages project → Settings → Bindings → Durable Object
 *          variable LOVE_ROOMS → Worker `yume-love-rooms` → class `LoveRoom`
 *          variable LOVE_ADMIN → Worker `yume-love-rooms` → class `LoveAdmin`
 *          env secret LOVE_ADMIN_KEY (shared with the admin Pages Function)
 *
 * LoveAdmin is a single global Durable Object (`idFromName('global')`) that
 * mirrors a safe, token-free summary of every room plus one row per revealed
 * round, so the protected `/love-admin` portal can list everyone's scores
 * without scanning room objects.
 */

import * as engine from '../shared/love-engine.js';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
  });
}

function safeSend(ws, payload) {
  try {
    ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
  } catch {
    // The close handler cleans up dead sockets.
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname !== '/ws' && url.pathname !== '/api/love/ws') {
      return json({ ok: false, error: 'not-found' }, 404);
    }
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return json({ ok: false, error: 'upgrade-required' }, 426);
    }
    if (!env.ROOMS) return json({ ok: false, error: 'rooms-binding-missing' }, 503);

    const mode = url.searchParams.get('mode') || 'join';
    let code = engine.normalizeCode(url.searchParams.get('code') || '');
    if (mode === 'create') code = engine.generateRoomCode();
    if (!engine.isValidCode(code)) return json({ ok: false, error: 'bad-code' }, 400);
    if (!['create', 'join', 'resume'].includes(mode)) return json({ ok: false, error: 'bad-mode' }, 400);

    url.searchParams.set('code', code);
    url.searchParams.set('mode', mode);

    const id = env.ROOMS.idFromName(code);
    const stub = env.ROOMS.get(id);
    return stub.fetch(new Request(url.toString(), request));
  },
};

export class LoveRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.room = null;
    this.loaded = false;
    this.queue = Promise.resolve();
  }

  // ---------- lifecycle ----------

  async fetch(request) {
    const url = new URL(request.url);
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
      return json({ ok: false, error: 'upgrade-required' }, 426);
    }
    const mode = url.searchParams.get('mode') || 'join';
    const code = engine.normalizeCode(url.searchParams.get('code') || '');
    if (!engine.isValidCode(code)) return json({ ok: false, error: 'bad-code' }, 400);

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ role: null, code, mode });
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws, message) {
    const raw = typeof message === 'string' ? message : new TextDecoder().decode(message);
    if (raw.length > engine.MAX_MESSAGE_BYTES * 2) {
      safeSend(ws, { type: 'error', code: 'TOO_LARGE', message: 'Message too large.' });
      return;
    }
    await this.enqueue(() => this.handleMessage(ws, raw));
  }

  async webSocketClose(ws, code) {
    await this.enqueue(async () => {
      try {
        ws.close(code, 'closed');
      } catch {
        // already closing
      }
      const att = ws.deserializeAttachment();
      if (att?.role) await this.broadcast();
    });
  }

  async webSocketError(ws) {
    await this.enqueue(async () => {
      const att = ws.deserializeAttachment();
      if (att?.role) await this.broadcast();
    });
  }

  enqueue(task) {
    const run = this.queue.then(task, task);
    this.queue = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  // ---------- storage ----------

  async ensureRoom() {
    if (this.loaded) return this.room;
    let stored = null;
    try {
      stored = await this.ctx.storage.get('room');
    } catch {
      stored = null;
    }
    if (engine.isRoomShape(stored) && !engine.isRoomStale(stored, Date.now())) {
      this.room = stored;
    } else {
      if (stored) {
        try {
          await this.ctx.storage.delete('room');
        } catch {
          // ignore
        }
      }
      this.room = null;
    }
    this.loaded = true;
    return this.room;
  }

  async saveRoom(room) {
    this.room = room;
    this.loaded = true;
    await this.ctx.storage.put('room', room);
  }

  /**
   * Mirror a public summary of the room to the global admin index. Best effort:
   * an admin-index hiccup must never break a couple's game.
   */
  async syncAdmin(room) {
    const admin = this.env.ADMIN;
    if (!admin || typeof admin.idFromName !== 'function') return;
    try {
      const stub = admin.get(admin.idFromName('global'));
      await stub.fetch('https://love-admin.internal/upsert', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(engine.roomSummary(room)),
      });
    } catch {
      // ignore — the next state change will try again
    }
  }

  // ---------- sockets ----------

  authedSockets() {
    const sockets = [];
    for (const ws of this.ctx.getWebSockets()) {
      let att = null;
      try {
        att = ws.deserializeAttachment();
      } catch {
        att = null;
      }
      if (att && att.role) sockets.push({ ws, att });
    }
    return sockets;
  }

  online() {
    const online = { p1: false, p2: false };
    for (const { att } of this.authedSockets()) {
      if (att.role === 'p1' || att.role === 'p2') online[att.role] = true;
    }
    return online;
  }

  statePayload(room) {
    return {
      type: 'state',
      state: engine.toPublicState(room, this.online()),
      serverNow: Date.now(),
    };
  }

  async broadcast() {
    const room = await this.ensureRoom();
    if (!room) return;
    const payload = JSON.stringify(this.statePayload(room));
    for (const { ws } of this.authedSockets()) safeSend(ws, payload);
  }

  sendFatal(ws, code, message) {
    safeSend(ws, { type: 'fatal', code, message });
    try {
      ws.close(4001, code);
    } catch {
      // ignore
    }
  }

  // ---------- protocol ----------

  async handleMessage(ws, raw) {
    let msg;
    try {
      msg = JSON.parse(raw);
    } catch {
      safeSend(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid message.' });
      return;
    }
    if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
      safeSend(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid message.' });
      return;
    }

    if (msg.type === 'ping') {
      safeSend(ws, { type: 'pong', t: msg.t ?? Date.now(), serverNow: Date.now() });
      return;
    }

    let att = null;
    try {
      att = ws.deserializeAttachment();
    } catch {
      att = null;
    }
    if (!att || !att.code) {
      this.sendFatal(ws, 'NOT_AUTHED', 'Connection was not initialised.');
      return;
    }

    if (msg.type === 'hello') {
      await this.handleHello(ws, att, msg);
      return;
    }

    if (!att.role) {
      safeSend(ws, { type: 'error', actionId: msg.actionId, code: 'NOT_AUTHED', message: 'Say hello first.' });
      return;
    }

    const room = await this.ensureRoom();
    if (!room || room.code !== att.code) {
      this.sendFatal(ws, 'ROOM_NOT_FOUND', 'This room is no longer available.');
      return;
    }

    if (msg.type !== 'action') {
      safeSend(ws, { type: 'error', actionId: msg.actionId, code: 'UNKNOWN_TYPE', message: 'Unknown message type.' });
      return;
    }

    const actionId = msg.actionId;
    const result = engine.applyAction(room, att.role, msg, Date.now());
    if (!result.ok) {
      safeSend(ws, { type: 'error', actionId, code: result.code, message: result.message });
      return;
    }
    if (result.changed) {
      await this.saveRoom(room);
      safeSend(ws, { type: 'ack', actionId, event: result.event || null });
      await this.broadcast();
      await this.syncAdmin(room);
    } else {
      safeSend(ws, { type: 'ack', actionId, event: null });
    }
  }

  async handleHello(ws, att, msg) {
    if (att.role) {
      safeSend(ws, { type: 'error', code: 'ALREADY_AUTHENTICATED', message: 'Already in a room.' });
      return;
    }
    const mode = att.mode || msg.mode;
    const code = att.code;
    let room = await this.ensureRoom();

    if (mode === 'create') {
      if (room) {
        this.sendFatal(ws, 'CODE_TAKEN', 'That room code is already in use. Please try again.');
        return;
      }
      room = engine.createRoom({ code, name: msg.name, now: Date.now() });
      const nextAtt = { ...att, role: 'p1', mode: 'resume' };
      ws.serializeAttachment(nextAtt);
      await this.saveRoom(room);
      safeSend(ws, {
        type: 'welcome',
        role: 'p1',
        code,
        token: room.participants.p1.token,
        state: engine.toPublicState(room, this.online()),
        serverNow: Date.now(),
      });
      await this.broadcast();
      await this.syncAdmin(room);
      return;
    }

    if (!room) {
      this.sendFatal(ws, 'ROOM_NOT_FOUND', 'We could not find a room with that code.');
      return;
    }

    if (mode === 'join') {
      const result = engine.joinRoom(room, { name: msg.name, now: Date.now() });
      if (!result.ok) {
        this.sendFatal(ws, result.code, result.message);
        return;
      }
      ws.serializeAttachment({ ...att, role: 'p2', mode: 'resume' });
      await this.saveRoom(room);
      safeSend(ws, {
        type: 'welcome',
        role: 'p2',
        code,
        token: result.token,
        state: engine.toPublicState(room, this.online()),
        serverNow: Date.now(),
      });
      await this.broadcast();
      await this.syncAdmin(room);
      return;
    }

    if (mode === 'resume') {
      const role = engine.resumeSession(room, msg.token);
      if (!role) {
        this.sendFatal(ws, 'INVALID_TOKEN', 'This device is not a member of that room.');
        return;
      }
      ws.serializeAttachment({ ...att, role, mode: 'resume' });
      safeSend(ws, {
        type: 'welcome',
        role,
        code,
        token: msg.token,
        state: engine.toPublicState(room, this.online()),
        serverNow: Date.now(),
      });
      await this.broadcast();
      return;
    }

    this.sendFatal(ws, 'BAD_MODE', 'Unknown hello mode.');
  }
}

/**
 * Global admin index. One instance (`global`) stores the latest safe summary of
 * every room and one row per revealed round. Only reachable through the
 * Pages Function `/api/love/admin/rooms`, which checks `LOVE_ADMIN_KEY`.
 */
export class LoveAdmin {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    const sql = ctx.storage.sql;
    sql.exec(`CREATE TABLE IF NOT EXISTS rooms (
      code TEXT PRIMARY KEY,
      updated_at INTEGER NOT NULL,
      revealed_at INTEGER,
      phase TEXT,
      data TEXT NOT NULL
    )`);
    sql.exec(`CREATE TABLE IF NOT EXISTS scores (
      code TEXT NOT NULL,
      round_no INTEGER NOT NULL,
      revealed_at INTEGER NOT NULL,
      score INTEGER NOT NULL,
      data TEXT NOT NULL,
      PRIMARY KEY (code, round_no)
    )`);
  }

  async fetch(request) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/upsert' && request.method === 'POST') {
        const body = await request.json();
        return this.upsert(body);
      }
      if (url.pathname === '/list' && request.method === 'GET') {
        return this.list();
      }
      if (url.pathname === '/delete' && request.method === 'POST') {
        const body = await request.json();
        return this.remove(body);
      }
    } catch {
      return json({ ok: false, error: 'admin-storage-error' }, 500);
    }
    return json({ ok: false, error: 'not-found' }, 404);
  }

  upsert(body) {
    if (!body || typeof body !== 'object' || !/^[A-Z0-9]{6}$/.test(String(body.code || ''))) {
      return json({ ok: false, error: 'bad-summary' }, 400);
    }
    const s = body;
    const sql = this.ctx.storage.sql;
    const updatedAt = Number(s.updatedAt) || Date.now();
    sql.exec(
      `INSERT INTO rooms (code, updated_at, revealed_at, phase, data) VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(code) DO UPDATE SET
         updated_at = excluded.updated_at,
         revealed_at = excluded.revealed_at,
         phase = excluded.phase,
         data = excluded.data`,
      String(s.code),
      updatedAt,
      s.revealedAt != null ? Number(s.revealedAt) : null,
      String(s.phase || ''),
      JSON.stringify(s)
    );
    const entry = engine.scoreEntry(s);
    if (entry) {
      sql.exec(
        `INSERT INTO scores (code, round_no, revealed_at, score, data) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(code, round_no) DO UPDATE SET
           revealed_at = excluded.revealed_at,
           score = excluded.score,
           data = excluded.data`,
        String(entry.code),
        Number(entry.round) || 1,
        Number(entry.revealedAt) || updatedAt,
        Number(entry.score) || 0,
        JSON.stringify(entry)
      );
    }
    return json({ ok: true });
  }

  list() {
    const sql = this.ctx.storage.sql;
    const rooms = [];
    for (const row of sql.exec('SELECT data FROM rooms ORDER BY updated_at DESC LIMIT 500').toArray()) {
      try {
        rooms.push(JSON.parse(row.data));
      } catch {
        // skip malformed row
      }
    }
    const scores = [];
    for (const row of sql.exec('SELECT data FROM scores ORDER BY revealed_at DESC LIMIT 500').toArray()) {
      try {
        scores.push(JSON.parse(row.data));
      } catch {
        // skip malformed row
      }
    }
    return json({ ok: true, serverNow: Date.now(), rooms, scores });
  }

  remove(body) {
    const code = String(body && body.code ? body.code : '')
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, '')
      .slice(0, 6);
    if (!/^[A-Z0-9]{6}$/.test(code)) return json({ ok: false, error: 'bad-code' }, 400);
    const sql = this.ctx.storage.sql;
    sql.exec('DELETE FROM rooms WHERE code = ?', code);
    sql.exec('DELETE FROM scores WHERE code = ?', code);
    return json({ ok: true, code });
  }
}
