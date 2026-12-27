import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ActionResult,
  ConnectionStatus,
  FatalInfo,
  LoveAction,
  PublicState,
  ServerMessage,
  Session,
} from './types';
import { STORAGE, isValidCode, loadJSON, normalizeCode, readInviteCode, removeKey, saveJSON } from './utils';

function readStoredSession(): Session | null {
  const raw = loadJSON<Partial<Session>>(STORAGE.session);
  if (!raw || typeof raw !== 'object') return null;
  if (raw.role !== 'p1' && raw.role !== 'p2') return null;
  if (typeof raw.code !== 'string' || !isValidCode(raw.code)) return null;
  if (typeof raw.token !== 'string' || raw.token.length < 16) return null;
  return {
    code: raw.code,
    role: raw.role,
    token: raw.token,
    name: typeof raw.name === 'string' ? raw.name : '',
  };
}

function socketUrl(mode: 'create' | 'join' | 'resume', code?: string): string {
  const override = (import.meta.env.VITE_LOVE_WS_URL as string | undefined)?.trim();
  if (override) {
    const url = new URL(override, window.location.href);
    if (mode === 'create') {
      url.searchParams.set('mode', 'create');
      url.searchParams.delete('code');
    } else {
      url.searchParams.set('mode', mode);
      url.searchParams.set('code', code ?? '');
    }
    return url.toString();
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const base = `${proto}//${window.location.host}/api/love/ws`;
  if (mode === 'create') return `${base}?mode=create`;
  return `${base}?mode=${mode}&code=${encodeURIComponent(code ?? '')}`;
}

const RECONNECT_DELAYS = [350, 800, 1500, 2500, 4000];

export interface LoveRoom {
  session: Session | null;
  room: PublicState | null;
  status: ConnectionStatus;
  fatal: FatalInfo | null;
  clockOffset: number;
  inviteCode: string;
  createRoom: (name: string) => Promise<ActionResult>;
  joinRoom: (code: string, name: string) => Promise<ActionResult>;
  leaveRoom: () => void;
  clearFatal: () => void;
  act: (action: LoveAction, payload?: Record<string, unknown>) => Promise<ActionResult>;
}

/**
 * Owns the WebSocket to the realtime room server:
 *  - create / join / resume handshakes,
 *  - automatic reconnect with backoff after refreshes or network drops,
 *  - action requests with ack/error correlation and timeouts,
 *  - a measured server-clock offset so shared timers stay accurate on both devices.
 */
export function useLoveRoom(): LoveRoom {
  const [inviteCode, setInviteCode] = useState<string>(() => readInviteCode());
  const [session, setSession] = useState<Session | null>(() => {
    const stored = readStoredSession();
    const invite = readInviteCode();
    if (stored && (!invite || invite === stored.code)) return stored;
    return null;
  });
  const [room, setRoom] = useState<PublicState | null>(null);
  const [status, setStatus] = useState<ConnectionStatus>(() => (session ? 'reconnecting' : 'idle'));
  const [fatal, setFatal] = useState<FatalInfo | null>(null);
  const [clockOffset, setClockOffset] = useState(0);

  const sessionRef = useRef<Session | null>(session);
  const statusRef = useRef<ConnectionStatus>(status);
  const wsRef = useRef<WebSocket | null>(null);
  const pendingRef = useRef(new Map<string, { resolve: (r: ActionResult) => void; timer: number }>());
  const connectWaitersRef = useRef<Array<(r: ActionResult) => void>>([]);
  const reconnectRef = useRef<{ timer: number | null; attempts: number }>({ timer: null, attempts: 0 });
  const heartbeatRef = useRef<number | null>(null);
  const connectTimerRef = useRef<number | null>(null);
  const lastMsgRef = useRef(0);
  const actionSeqRef = useRef(0);

  function setStatusBoth(next: ConnectionStatus) {
    statusRef.current = next;
    setStatus(next);
  }

  function stopHeartbeat() {
    if (heartbeatRef.current != null) {
      window.clearInterval(heartbeatRef.current);
      heartbeatRef.current = null;
    }
  }

  function startHeartbeat() {
    stopHeartbeat();
    lastMsgRef.current = Date.now();
    heartbeatRef.current = window.setInterval(() => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      if (Date.now() - lastMsgRef.current > 45000) {
        // Silent half-open connection: force a reconnect.
        try {
          ws.close();
        } catch {
          // ignore
        }
        return;
      }
      try {
        ws.send(JSON.stringify({ type: 'ping', t: Date.now() }));
      } catch {
        // ignore — the close handler reconnects
      }
    }, 15000);
  }

  function resolveConnectWaiters(result: ActionResult) {
    if (connectTimerRef.current != null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    const waiters = connectWaitersRef.current;
    connectWaitersRef.current = [];
    for (const resolve of waiters) resolve(result);
  }

  function resolvePending(result: ActionResult) {
    for (const [, pending] of pendingRef.current) {
      window.clearTimeout(pending.timer);
      pending.resolve(result);
    }
    pendingRef.current.clear();
  }

  function clearReconnectTimer() {
    if (reconnectRef.current.timer != null) {
      window.clearTimeout(reconnectRef.current.timer);
      reconnectRef.current.timer = null;
    }
  }

  function scheduleReconnect() {
    if (reconnectRef.current.timer != null) return;
    const attempt = reconnectRef.current.attempts;
    const delay = RECONNECT_DELAYS[Math.min(attempt, RECONNECT_DELAYS.length - 1)];
    reconnectRef.current.attempts = attempt + 1;
    reconnectRef.current.timer = window.setTimeout(() => {
      reconnectRef.current.timer = null;
      const current = sessionRef.current;
      if (!current || wsRef.current) return;
      setStatusBoth('reconnecting');
      openSocket('resume', { code: current.code, token: current.token });
    }, delay);
  }

  function handleFatal(ws: WebSocket, msg: { code: string; message: string }) {
    if (wsRef.current === ws) wsRef.current = null;
    try {
      ws.close();
    } catch {
      // ignore
    }
    stopHeartbeat();
    clearReconnectTimer();
    resolveConnectWaiters({ ok: false, code: msg.code, message: msg.message });
    resolvePending({ ok: false, code: msg.code, message: msg.message });
    reconnectRef.current.attempts = 0;
    const info: FatalInfo = { code: msg.code, message: msg.message };

    if (sessionRef.current) {
      // A resume failed for good (room expired / token rejected): forget it.
      sessionRef.current = null;
      removeKey(STORAGE.session);
      setSession(null);
      setRoom(null);
      setFatal(info);
      setStatusBoth('fatal');
    } else {
      setFatal(info);
      setStatusBoth('idle');
    }
  }

  function handleMessage(ws: WebSocket, raw: string) {
    lastMsgRef.current = Date.now();
    let msg: ServerMessage;
    try {
      msg = JSON.parse(raw) as ServerMessage;
    } catch {
      return;
    }

    switch (msg.type) {
      case 'welcome': {
        const next: Session = {
          code: msg.code,
          role: msg.role,
          token: msg.token,
          name: msg.state.names[msg.role] ?? '',
        };
        sessionRef.current = next;
        saveJSON(STORAGE.session, next);
        saveJSON(STORAGE.name, next.name);
        reconnectRef.current.attempts = 0;
        setSession(next);
        setRoom(msg.state);
        setClockOffset(msg.serverNow - Date.now());
        setFatal(null);
        setInviteCode('');
        setStatusBoth('connected');
        startHeartbeat();
        try {
          if (window.location.search) window.history.replaceState(null, '', window.location.pathname);
        } catch {
          // history API can be restricted in embedded frames; harmless
        }
        resolveConnectWaiters({ ok: true });
        break;
      }

      case 'state': {
        setRoom(msg.state);
        setClockOffset(msg.serverNow - Date.now());
        if (statusRef.current !== 'connected') {
          // Defensive: a state frame means the socket is authenticated and live.
          reconnectRef.current.attempts = 0;
          setStatusBoth('connected');
          startHeartbeat();
          resolveConnectWaiters({ ok: true });
        }
        break;
      }

      case 'ack': {
        if (!msg.actionId) break;
        const pending = pendingRef.current.get(msg.actionId);
        if (pending) {
          window.clearTimeout(pending.timer);
          pendingRef.current.delete(msg.actionId);
          pending.resolve({ ok: true, event: msg.event ?? null });
        }
        break;
      }

      case 'error': {
        if (msg.actionId) {
          const pending = pendingRef.current.get(msg.actionId);
          if (pending) {
            window.clearTimeout(pending.timer);
            pendingRef.current.delete(msg.actionId);
            pending.resolve({ ok: false, code: msg.code, message: msg.message });
          }
        }
        break;
      }

      case 'fatal': {
        handleFatal(ws, msg);
        break;
      }

      default:
        break;
    }
  }

  function openSocket(
    mode: 'create' | 'join' | 'resume',
    opts: { name?: string; code?: string; token?: string }
  ) {
    const previous = wsRef.current;
    wsRef.current = null;
    if (previous) {
      try {
        previous.close();
      } catch {
        // ignore
      }
    }
    clearReconnectTimer();

    let ws: WebSocket;
    try {
      ws = new WebSocket(socketUrl(mode, opts.code));
    } catch {
      resolveConnectWaiters({
        ok: false,
        code: 'NETWORK',
        message: 'We could not reach the live room server. Please try again.',
      });
      if (sessionRef.current) {
        setStatusBoth('reconnecting');
        scheduleReconnect();
      } else {
        setStatusBoth('idle');
      }
      return;
    }

    wsRef.current = ws;
    lastMsgRef.current = Date.now();

    ws.onopen = () => {
      if (wsRef.current !== ws) return;
      lastMsgRef.current = Date.now();
      try {
        if (mode === 'create') {
          ws.send(JSON.stringify({ type: 'hello', mode: 'create', name: opts.name ?? '' }));
        } else if (mode === 'join') {
          ws.send(JSON.stringify({ type: 'hello', mode: 'join', name: opts.name ?? '' }));
        } else {
          ws.send(JSON.stringify({ type: 'hello', mode: 'resume', token: opts.token ?? '' }));
        }
      } catch {
        // close handler recovers
      }
    };

    ws.onmessage = (event) => {
      if (wsRef.current !== ws) return;
      if (typeof event.data === 'string') handleMessage(ws, event.data);
    };

    ws.onerror = () => {
      // Browsers always follow an error with close; recovery lives there.
    };

    ws.onclose = () => {
      if (wsRef.current !== ws) return;
      wsRef.current = null;
      stopHeartbeat();
      resolveConnectWaiters({
        ok: false,
        code: 'NETWORK',
        message: 'We could not reach the live room server. Please try again.',
      });
      resolvePending({
        ok: false,
        code: 'DISCONNECTED',
        message: 'The connection dropped — reconnecting…',
      });
      if (sessionRef.current) {
        setStatusBoth('reconnecting');
        scheduleReconnect();
      } else {
        setStatusBoth('idle');
      }
    };
  }

  function connectFresh(
    mode: 'create' | 'join',
    opts: { name: string; code?: string }
  ): Promise<ActionResult> {
    clearReconnectTimer();
    reconnectRef.current.attempts = 0;
    resolveConnectWaiters({ ok: false, code: 'CANCELLED' });
    setFatal(null);
    setStatusBoth('connecting');

    return new Promise<ActionResult>((resolve) => {
      connectWaitersRef.current.push(resolve);
      if (connectTimerRef.current != null) window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = window.setTimeout(() => {
        connectTimerRef.current = null;
        const ws = wsRef.current;
        wsRef.current = null;
        try {
          ws?.close();
        } catch {
          // ignore
        }
        resolveConnectWaiters({
          ok: false,
          code: 'TIMEOUT',
          message: 'The room server took too long to answer. Please try again.',
        });
        if (sessionRef.current) {
          setStatusBoth('reconnecting');
          scheduleReconnect();
        } else {
          setStatusBoth('idle');
        }
      }, 10000);
      openSocket(mode, opts);
    });
  }

  const createRoom = useCallback((name: string): Promise<ActionResult> => {
    return connectFresh('create', { name });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const joinRoom = useCallback((rawCode: string, name: string): Promise<ActionResult> => {
    const code = normalizeCode(rawCode);
    if (!isValidCode(code)) {
      return Promise.resolve({
        ok: false,
        code: 'BAD_CODE',
        message: 'That room code should be 6 letters or numbers, like HEART2. Double-check and try again.',
      });
    }
    return connectFresh('join', { name, code });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const act = useCallback((action: LoveAction, payload: Record<string, unknown> = {}): Promise<ActionResult> => {
    const ws = wsRef.current;
    if (!ws || ws.readyState !== WebSocket.OPEN || statusRef.current !== 'connected') {
      return Promise.resolve({
        ok: false,
        code: 'OFFLINE',
        message: 'Still reconnecting to your room — try again in a moment.',
      });
    }
    const actionId = `a${Date.now().toString(36)}-${(actionSeqRef.current += 1)}`;
    return new Promise<ActionResult>((resolve) => {
      const timer = window.setTimeout(() => {
        pendingRef.current.delete(actionId);
        resolve({
          ok: false,
          code: 'TIMEOUT',
          message: 'That took a little too long. Please try again.',
        });
      }, 8000);
      pendingRef.current.set(actionId, { resolve, timer });
      try {
        ws.send(JSON.stringify({ type: 'action', actionId, action, ...payload }));
      } catch {
        window.clearTimeout(timer);
        pendingRef.current.delete(actionId);
        resolve({ ok: false, code: 'OFFLINE', message: 'Connection lost — reconnecting…' });
      }
    });
  }, []);

  const leaveRoom = useCallback(() => {
    clearReconnectTimer();
    if (connectTimerRef.current != null) {
      window.clearTimeout(connectTimerRef.current);
      connectTimerRef.current = null;
    }
    stopHeartbeat();
    const ws = wsRef.current;
    wsRef.current = null;
    try {
      ws?.close();
    } catch {
      // ignore
    }
    resolvePending({ ok: false, code: 'LEFT', message: 'You left the room.' });
    resolveConnectWaiters({ ok: false, code: 'LEFT', message: 'You left the room.' });
    reconnectRef.current.attempts = 0;
    sessionRef.current = null;
    removeKey(STORAGE.session);
    setSession(null);
    setRoom(null);
    setFatal(null);
    setInviteCode('');
    setStatusBoth('idle');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const clearFatal = useCallback(() => {
    setFatal(null);
    if (statusRef.current === 'fatal') setStatusBoth('idle');
  }, []);

  useEffect(() => {
    const initial = sessionRef.current;
    if (initial) {
      setStatusBoth('reconnecting');
      openSocket('resume', { code: initial.code, token: initial.token });
    }

    const wake = () => {
      const current = sessionRef.current;
      if (!current) return;
      const ws = wsRef.current;
      if (ws && Date.now() - lastMsgRef.current > 45000) {
        try {
          ws.close();
        } catch {
          // ignore
        }
        return;
      }
      if (!ws && statusRef.current === 'reconnecting') {
        clearReconnectTimer();
        openSocket('resume', { code: current.code, token: current.token });
      }
    };
    const onVisible = () => {
      if (!document.hidden) wake();
    };
    window.addEventListener('online', wake);
    document.addEventListener('visibilitychange', onVisible);

    return () => {
      window.removeEventListener('online', wake);
      document.removeEventListener('visibilitychange', onVisible);
      clearReconnectTimer();
      if (connectTimerRef.current != null) {
        window.clearTimeout(connectTimerRef.current);
        connectTimerRef.current = null;
      }
      stopHeartbeat();
      resolveConnectWaiters({ ok: false, code: 'CANCELLED', message: '' });
      resolvePending({ ok: false, code: 'CANCELLED', message: '' });
      const ws = wsRef.current;
      wsRef.current = null;
      try {
        ws?.close();
      } catch {
        // ignore
      }
    };
    // The connection is created once per mount; helpers above only touch refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return {
    session,
    room,
    status,
    fatal,
    clockOffset,
    inviteCode,
    createRoom,
    joinRoom,
    leaveRoom,
    clearFatal,
    act,
  };
}
