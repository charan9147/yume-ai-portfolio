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
