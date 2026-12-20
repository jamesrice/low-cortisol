import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';

/** Serve `/scenes/` -> `/scenes/index.html` in dev & preview so it matches Cloudflare Workers Static Assets. */
function scenesDirectoryIndexPlugin(): Plugin {
  const rewrite = (
    req: { url?: string },
    _res: unknown,
    next: () => void
  ) => {
    if (req.url && /^\/scenes\/?(?:\?|$)/.test(req.url)) {
      const qIdx = req.url.indexOf('?');
      const qs = qIdx >= 0 ? req.url.slice(qIdx) : '';
      req.url = `/scenes/index.html${qs}`;
    }
    next();
  };
  return {
    name: 'scenes-directory-index',
    configureServer(server) {
      server.middlewares.use(rewrite);
    },
    configurePreviewServer(server) {
      server.middlewares.use(rewrite);
    },
  };
}

/**
 * Dev-only middleware (`configureServer` ONLY — never active in `vite build` or `vite preview`)
 * that signals dev mode to Scenery's visual tuner and persists locked parameters into
 * `public/scenery/sceneryConfig.js`.
 */
function sceneryDevConfigPlugin(): Plugin {
  return {
    name: 'scenery-dev-config-lock',
    configureServer(server) {
      server.middlewares.use(async (req, res, next) => {
        if (!req.url) {
          next();
          return;
        }
        const pathname = req.url.split('?')[0];
        if (pathname === '/__scenery/dev-status' && req.method === 'GET') {
          res.statusCode = 200;
          res.setHeader('Content-Type', 'application/json');
          res.end(JSON.stringify({ dev: true, canWriteConfig: true }));
          return;
        }
        if (pathname === '/__scenery/lock-config' && req.method === 'POST') {
          try {
            const chunks: Buffer[] = [];
            for await (const chunk of req) {
              chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            }
            const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
            const cfgPath = path.resolve(
              import.meta.dirname,
              'public/scenery/sceneryConfig.js'
            );
            const cfgMod = await import(
              `${cfgPath}?t=${Date.now()}`
            );
            const block = cfgMod.serializeLockedConfigBlock(body.landscapes || body);
            const existingSource = fs.readFileSync(cfgPath, 'utf8');
            const markerRegex =
              /\/\/ @scenery-locked-start[\s\S]*?\/\/ @scenery-locked-end/;
            if (!markerRegex.test(existingSource)) {
              throw new Error('Locked config markers not found in sceneryConfig.js');
            }
            const updatedSource = existingSource.replace(markerRegex, block);
            fs.writeFileSync(cfgPath, updatedSource, 'utf8');

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true }));
          } catch (err) {
            res.statusCode = 400;
            res.setHeader('Content-Type', 'application/json');
            res.end(
              JSON.stringify({
                ok: false,
                error: err instanceof Error ? err.message : 'Invalid config payload',
              })
            );
          }
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    scenesDirectoryIndexPlugin(),
    sceneryDevConfigPlugin(),
  ],
  optimizeDeps: {
    entries: ['index.html'],
  },
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, '.'),
    },
  },
});
