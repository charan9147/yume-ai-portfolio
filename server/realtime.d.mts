import type { Server } from 'node:http';
import type { WebSocketServer } from 'ws';

export interface RealtimeServerOptions {
  port?: number;
  host?: string;
  dataFile?: string;
  quiet?: boolean;
  adminKey?: string;
}

export interface RealtimeServerInstance {
  port: number;
  server: Server;
  wss: WebSocketServer;
  rooms: Record<string, unknown>;
  close: () => Promise<void>;
  flushSync: () => void;
}

export function startRealtimeServer(options?: RealtimeServerOptions): Promise<RealtimeServerInstance>;
