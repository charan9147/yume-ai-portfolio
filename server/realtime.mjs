/**
 * Anniversary Couple Quiz — local realtime room server.
 *
 * Started automatically by the Vite dev/preview server (see vite.config.ts) so
 * `npm run dev` is the only command needed. It speaks the exact same JSON
 * protocol as the Cloudflare Durable Object in `realtime/worker.js`, and
 * persists rooms to `.data/love-rooms.json` so refreshes, server restarts and
 * short disconnections never lose a couple's progress.
 *
 * Transport: WebSocket at `/api/love/ws` (also `/ws`).
 * First message must be `hello`:
 *   { type: 'hello', mode: 'create', name }
 *   { type: 'hello', mode: 'join', name }        // ?mode=join&code=CODE
 *   { type: 'hello', mode: 'resume', token }     // ?mode=resume&code=CODE
 * Then: { type: 'action', actionId, action, ...payload } and { type: 'ping' }.
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import * as engine from '../shared/love-engine.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_DATA_FILE = path.resolve(__dirname, '..', '.data', 'love-rooms.json');
const HEARTBEAT_MS = 25000;
const SAVE_DEBOUNCE_MS = 40;

function safeSend(ws, payload) {
  if (ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(typeof payload === 'string' ? payload : JSON.stringify(payload));
  } catch {
    // The close handler cleans up.
  }
}

function parseJson(raw) {
  try {
    return JSON.parse(typeof raw === 'string' ? raw : raw.toString('utf8'));
  } catch {
    return null;
  }
}

/**
 * @param {{ port?: number, host?: string, dataFile?: string, quiet?: boolean, adminKey?: string }} [options]
 */
export async function startRealtimeServer(options = {}) {
  const port = Number(options.port ?? process.env.LOVE_REALTIME_PORT ?? 8791);
  const host = options.host ?? '127.0.0.1';
  const dataFile = options.dataFile ?? process.env.LOVE_DATA_FILE ?? DEFAULT_DATA_FILE;
  const quiet = options.quiet ?? false;
  const usingDefaultAdminKey = !(options.adminKey ?? process.env.LOVE_ADMIN_KEY);
  const adminKey = String(options.adminKey ?? process.env.LOVE_ADMIN_KEY ?? 'love-admin-local');

  /** @type {Record<string, any>} */
  let rooms = {};
  /** Rooms removed from the admin view until they change again. code -> updatedAt */
  const hiddenUntil = new Map();
  /** Revealed round history for the admin view. `${code}:${round}` -> entry */
  const scoreHistory = new Map();
  /** @type {Map<string, Map<WebSocket, { role: string | null, alive: boolean, code: string }>>} */
  const clients = new Map();

  // ---------- persistence ----------
  try {
    const raw = await fsp.readFile(dataFile, 'utf8');
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && parsed.rooms && typeof parsed.rooms === 'object') {
      const now = Date.now();
      for (const [code, room] of Object.entries(parsed.rooms)) {
        if (engine.isRoomShape(room) && !engine.isRoomStale(room, now)) rooms[code] = room;
      }
    }
  } catch {
    rooms = {};
  }

  let saveTimer = null;
  let writing = Promise.resolve();
  let dirty = false;

  const writeNow = () => {
    saveTimer = null;
    if (!dirty) return writing;
    dirty = false;
    const snapshot = JSON.stringify({ version: 1, savedAt: Date.now(), rooms }, null, 0);
    writing = writing
      .then(async () => {
        await fsp.mkdir(path.dirname(dataFile), { recursive: true });
        const tmp = `${dataFile}.${process.pid}.tmp`;
        await fsp.writeFile(tmp, snapshot, 'utf8');
        await fsp.rename(tmp, dataFile);
      })
      .catch((error) => {
        if (!quiet) console.error('[love-realtime] save failed:', error?.message || error);
      });
    return writing;
  };

  const scheduleSave = () => {
    dirty = true;
    if (saveTimer) return;
    saveTimer = setTimeout(() => {
      saveTimer = null;
      writeNow();
    }, SAVE_DEBOUNCE_MS);
    // Never keep the Node process alive just for a pending save.
    if (typeof saveTimer.unref === 'function') saveTimer.unref();
  };

  const flushSync = () => {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    if (!dirty) return;
    dirty = false;
    try {
      fs.mkdirSync(path.dirname(dataFile), { recursive: true });
      fs.writeFileSync(dataFile, JSON.stringify({ version: 1, savedAt: Date.now(), rooms }), 'utf8');
    } catch {
      // best effort on shutdown
    }
  };

  // ---------- room helpers ----------
  const connections = (code) => {
    let map = clients.get(code);
    if (!map) {
      map = new Map();
      clients.set(code, map);
    }
    return map;
  };

  const onlineFor = (code) => {
    const online = { p1: false, p2: false };
    const map = clients.get(code);
    if (!map) return online;
    for (const [ws, meta] of map) {
      if (meta.role && ws.readyState === WebSocket.OPEN) online[meta.role] = true;
    }
    return online;
  };

  const send = (ws, payload) => safeSend(ws, payload);

  const broadcast = (code) => {
    const room = rooms[code];
    if (!room) return;
    const state = engine.toPublicState(room, onlineFor(code));
    const message = JSON.stringify({ type: 'state', state, serverNow: Date.now() });
    const map = clients.get(code);
    if (!map) return;
    for (const [ws, meta] of map) {
      if (meta.role) safeSend(ws, message);
    }
  };

  const rejectHello = (ws, code, message) => {
    send(ws, { type: 'fatal', code, message });
    // Give the frame a moment to flush before closing.
    setTimeout(() => {
      try {
        ws.close(4000 + 1, code);
      } catch {
        // already closed
      }
    }, 30);
  };

  const handleHello = (ws, meta, msg, url) => {
    if (meta.role) {
      send(ws, { type: 'error', code: 'ALREADY_AUTHENTICATED', message: 'Already in a room.' });
      return;
    }
    const mode = msg.mode;
    const name = msg.name;

    if (mode === 'create') {
      let code = '';
      for (let attempt = 0; attempt < 20; attempt += 1) {
        code = engine.generateRoomCode();
        const existing = rooms[code];
        if (!existing || engine.isRoomStale(existing)) break;
      }
      const room = engine.createRoom({ code, name, now: Date.now() });
      rooms[code] = room;
      meta.role = 'p1';
      meta.code = code;
      connections(code).set(ws, meta);
      scheduleSave();
      send(ws, {
        type: 'welcome',
        role: 'p1',
        code,
        token: room.participants.p1.token,
        state: engine.toPublicState(room, onlineFor(code)),
        serverNow: Date.now(),
      });
      broadcast(code);
      return;
    }

    const code = engine.normalizeCode(url.searchParams.get('code') || '');
    if (!engine.isValidCode(code)) {
      rejectHello(ws, 'BAD_CODE', 'That room code does not look right.');
      return;
    }
    const room = rooms[code];
    if (!room || engine.isRoomStale(room)) {
      if (room) delete rooms[code];
      rejectHello(ws, 'ROOM_NOT_FOUND', 'We could not find a room with that code.');
      return;
    }

    if (mode === 'join') {
      const result = engine.joinRoom(room, { name, now: Date.now() });
      if (!result.ok) {
        rejectHello(ws, result.code, result.message);
        return;
      }
      meta.role = 'p2';
      meta.code = code;
      connections(code).set(ws, meta);
      scheduleSave();
      send(ws, {
        type: 'welcome',
        role: 'p2',
        code,
        token: result.token,
        state: engine.toPublicState(room, onlineFor(code)),
        serverNow: Date.now(),
      });
      broadcast(code);
      return;
    }

    if (mode === 'resume') {
      const role = engine.resumeSession(room, msg.token);
      if (!role) {
        rejectHello(ws, 'INVALID_TOKEN', 'This device is not a member of that room.');
        return;
      }
      meta.role = role;
      meta.code = code;
      connections(code).set(ws, meta);
      send(ws, {
        type: 'welcome',
        role,
        code,
        token: msg.token,
        state: engine.toPublicState(room, onlineFor(code)),
        serverNow: Date.now(),
      });
      broadcast(code);
      return;
    }

    rejectHello(ws, 'BAD_MODE', 'Unknown hello mode.');
  };

  const handleAction = (ws, meta, msg, code) => {
    const actionId = msg.actionId;
    const room = rooms[code];
    if (!room) {
      send(ws, { type: 'error', actionId, code: 'ROOM_NOT_FOUND', message: 'Room not found.' });
      return;
    }
    const result = engine.applyAction(room, meta.role, msg, Date.now());
    if (!result.ok) {
      send(ws, { type: 'error', actionId, code: result.code, message: result.message });
      return;
    }
    if (result.changed) {
      hiddenUntil.delete(code);
      scheduleSave();
      send(ws, { type: 'ack', actionId, event: result.event || null });
      broadcast(code);
    } else {
      send(ws, { type: 'ack', actionId, event: null });
    }
  };

  // ---------- admin API helpers ----------
  const safeEqual = (a, b) => {
    const ab = Buffer.from(String(a ?? ''), 'utf8');
    const bb = Buffer.from(String(b ?? ''), 'utf8');
    if (!ab.length || ab.length !== bb.length) return false;
    try {
      return timingSafeEqual(ab, bb);
    } catch {
      return false;
    }
  };

  const adminAuthorized = (req) => {
    const header = String(req.headers.authorization || '');
    const bearer = header.toLowerCase().startsWith('bearer ') ? header.slice(7).trim() : '';
    const direct = String(req.headers['x-admin-key'] || '').trim();
    const given = bearer || direct;
    return !!given && safeEqual(given, adminKey);
  };

  const buildAdminPayload = () => {
    const now = Date.now();
    const roomList = [];
    const visibleCodes = new Set();
    for (const room of Object.values(rooms)) {
      if (!engine.isRoomShape(room) || engine.isRoomStale(room, now)) continue;
      if (hiddenUntil.get(room.code) === room.updatedAt) continue;
      visibleCodes.add(room.code);
      const summary = engine.roomSummary(room);
      roomList.push(summary);
      const entry = engine.scoreEntry(summary);
      if (entry) scoreHistory.set(`${room.code}:${entry.round}`, entry);
    }
    const scores = [];
    for (const entry of scoreHistory.values()) {
      if (visibleCodes.has(entry.code)) scores.push(entry);
    }
    roomList.sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    scores.sort((a, b) => (b.revealedAt || 0) - (a.revealedAt || 0));
    return { ok: true, serverNow: now, rooms: roomList, scores };
  };

  // ---------- HTTP + WebSocket ----------
  const server = http.createServer((req, res) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname === '/health') {
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify({ ok: true, service: 'love-realtime', rooms: Object.keys(rooms).length }));
      return;
    }
    if (url.pathname === '/api/love/admin/rooms') {
      const headers = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };
      if (!adminAuthorized(req)) {
        res.writeHead(401, headers);
        res.end(JSON.stringify({ ok: false, error: 'unauthorized' }));
        return;
      }
      if (req.method === 'GET') {
        res.writeHead(200, headers);
        res.end(JSON.stringify(buildAdminPayload()));
        return;
      }
      if (req.method === 'DELETE') {
        const code = engine.normalizeCode(url.searchParams.get('code') || '');
        if (!engine.isValidCode(code)) {
          res.writeHead(400, headers);
          res.end(JSON.stringify({ ok: false, error: 'bad-code' }));
          return;
        }
        const room = rooms[code];
        if (room) hiddenUntil.set(code, room.updatedAt);
        for (const key of [...scoreHistory.keys()]) {
          if (key.startsWith(`${code}:`)) scoreHistory.delete(key);
        }
        res.writeHead(200, headers);
        res.end(JSON.stringify({ ok: true, code }));
        return;
      }
      res.writeHead(405, headers);
      res.end(JSON.stringify({ ok: false, error: 'method-not-allowed' }));
      return;
    }
    res.writeHead(404, { 'content-type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ ok: false, error: 'not-found' }));
  });

  const wss = new WebSocketServer({ noServer: true, maxPayload: 16 * 1024 });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url || '/', `http://${req.headers.host || 'localhost'}`);
    if (url.pathname !== '/ws' && url.pathname !== '/api/love/ws') {
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req, url);
    });
  });

  wss.on('connection', (ws, _req, url) => {
    /** @type {{ role: string | null, alive: boolean, code: string }} */
    const meta = { role: null, alive: true, code: engine.normalizeCode(url.searchParams.get('code') || '') };
    socketMeta.set(ws, meta);

    ws.on('pong', () => {
      meta.alive = true;
    });

    ws.on('message', (raw) => {
      if (raw.length > engine.MAX_MESSAGE_BYTES) {
        send(ws, { type: 'error', code: 'TOO_LARGE', message: 'Message too large.' });
        return;
      }
      const msg = parseJson(raw);
      if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') {
        send(ws, { type: 'error', code: 'BAD_JSON', message: 'Invalid message.' });
        return;
      }

      if (msg.type === 'ping') {
        send(ws, { type: 'pong', t: msg.t ?? Date.now(), serverNow: Date.now() });
        return;
      }

      if (msg.type === 'hello') {
        handleHello(ws, meta, msg, url);
        return;
      }

      if (!meta.role || !meta.code) {
        send(ws, { type: 'error', actionId: msg.actionId, code: 'NOT_AUTHED', message: 'Say hello first.' });
        return;
      }

      if (msg.type === 'action') {
        handleAction(ws, meta, msg, meta.code);
        return;
      }

      send(ws, { type: 'error', actionId: msg.actionId, code: 'UNKNOWN_TYPE', message: 'Unknown message type.' });
    });

    const cleanup = () => {
      if (!meta.code) return;
      const map = clients.get(meta.code);
      if (!map) return;
      const hadRole = !!meta.role;
      map.delete(ws);
      if (map.size === 0) clients.delete(meta.code);
      if (hadRole) broadcast(meta.code);
    };

    ws.on('close', cleanup);
    ws.on('error', () => {
      try {
        ws.terminate();
      } catch {
        // ignore
      }
    });
  });

  /** @type {WeakMap<WebSocket, { role: string | null, alive: boolean, code: string }>} */
  const socketMeta = new WeakMap();

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const meta = socketMeta.get(ws);
      if (meta) {
        if (!meta.alive) {
          try {
            ws.terminate();
          } catch {
            // ignore
          }
          continue;
        }
        meta.alive = false;
      }
      try {
        ws.ping();
      } catch {
        // ignore
      }
    }
  }, HEARTBEAT_MS);
  if (typeof heartbeat.unref === 'function') heartbeat.unref();

  await new Promise((resolve, reject) => {
    const onError = (error) => {
      reject(error);
    };
    server.once('error', onError);
    server.listen(port, host, () => {
      server.off('error', onError);
      resolve(undefined);
    });
  });

  if (!quiet) {
    const address = server.address();
    const actualPort = typeof address === 'object' && address ? address.port : port;
    console.log(`[love-realtime] listening on ws://${host}:${actualPort}/api/love/ws  ·  data: ${path.relative(process.cwd(), dataFile)}`);
    console.log(
      `[love-realtime] admin API: /api/love/admin/rooms${usingDefaultAdminKey ? '  ·  dev key: love-admin-local' : '  ·  key from LOVE_ADMIN_KEY'}`
    );
  }

  const close = async () => {
    clearInterval(heartbeat);
    for (const ws of wss.clients) {
      try {
        ws.close(1001, 'server shutting down');
      } catch {
        // ignore
      }
    }
    await new Promise((resolve) => {
      wss.close(() => resolve(undefined));
      server.close(() => resolve(undefined));
      // Do not hang on lingering keep-alive sockets.
      setTimeout(resolve, 250).unref?.();
    });
    flushSync();
    await writing.catch(() => {});
  };

  return {
    port: typeof server.address() === 'object' && server.address() ? server.address().port : port,
    server,
    wss,
    rooms,
    close,
    flushSync,
  };
}

// Allow `node server/realtime.mjs` as a standalone process.
if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const instance = await startRealtimeServer();
  const shutdown = async () => {
    await instance.close();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
