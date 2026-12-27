import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

const REALTIME_PORT = Number(process.env.LOVE_REALTIME_PORT || 8791);
const REALTIME_TARGET = `http://127.0.0.1:${REALTIME_PORT}`;

function entryPath(name: string): string {
  return fileURLToPath(new URL(name, import.meta.url));
}

/**
 * Starts the local Anniversary Quiz realtime room server alongside `vite dev`
 * and `vite preview`, and proxies `/api/love/ws` to it so the browser always
 * talks to the same origin. In production on Cloudflare Pages the same path is
 * served by `functions/api/love/ws.js` → Durable Object.
 */
function loveRealtime(): Plugin {
  let stop: (() => Promise<void>) | null = null;

  const start = async (httpServer: { once: (event: string, cb: () => void) => void } | null) => {
    if (stop) return;
    try {
      const mod = await import('./server/realtime.mjs');
      const instance = await mod.startRealtimeServer({ port: REALTIME_PORT });
      stop = () => instance.close();
      httpServer?.once('close', () => {
        const fn = stop;
        stop = null;
        void fn?.();
      });
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'EADDRINUSE') {
        console.warn(
          `[love-realtime] port ${REALTIME_PORT} is already in use — assuming a realtime server is running there.`
        );
      } else {
        console.error('[love-realtime] failed to start the local realtime server:', error);
      }
    }
  };

  return {
    name: 'love-realtime',
    async configureServer(server) {
      await start(server.httpServer);
    },
    async configurePreviewServer(server) {
      await start(server.httpServer);
    },
  };
}

/**
 * Serves the standalone anniversary site at the clean URL `/anniversary`
 * without touching the portfolio's routes. On Cloudflare Pages the same rewrite
 * comes from `public/_redirects`.
 */
function anniversaryRoutes(): Plugin {
  const rewrite = (req: { url?: string }, _res: unknown, next: () => void) => {
    const raw = req.url || '/';
    const queryIndex = raw.indexOf('?');
    const pathname = queryIndex >= 0 ? raw.slice(0, queryIndex) : raw;
    const search = queryIndex >= 0 ? raw.slice(queryIndex) : '';
    if (pathname === '/anniversary' || pathname === '/anniversary/') {
      req.url = `/anniversary.html${search}`;
    }
    next();
  };

  return {
    name: 'anniversary-routes',
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

const loveProxy = {
  '/api/love/ws': {
    target: REALTIME_TARGET,
    ws: true,
    changeOrigin: false,
  },
};

export default defineConfig({
  plugins: [react(), tailwindcss(), anniversaryRoutes(), loveRealtime()],
  build: {
    outDir: 'dist',
    target: 'es2020',
    cssCodeSplit: true,
    sourcemap: false,
    assetsInlineLimit: 2048,
    rollupOptions: {
      input: {
        main: entryPath('index.html'),
        anniversary: entryPath('anniversary.html'),
      },
    },
  },
  server: {
    port: 5173,
    host: '127.0.0.1',
    proxy: loveProxy,
  },
  preview: {
    proxy: loveProxy,
  },
});
