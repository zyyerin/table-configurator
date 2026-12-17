import { defineConfig, loadEnv, type Connect, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { localLedger } from './server/localLedger';
import { design, maxBodyBytes } from './server/design';

// Local development and preview use the same handler as the deployed function.
function localDesigner(mode: string): Plugin {
  const configure = ({ middlewares }: { middlewares: Connect.Server }) => {
    const { ZHIPU_API_KEY, ZHIPU_MODEL, ZHIPU_TRIAL_PASSWORD } = loadEnv(mode, process.cwd(), 'ZHIPU_');
    const trial = { store: localLedger(), password: ZHIPU_TRIAL_PASSWORD };
    middlewares.use('/api/table-design', async (req, res) => {
      res.setHeader('Cache-Control', 'no-store');
      if (req.method !== 'POST' || req.headers['content-type']?.split(';')[0] !== 'application/json') {
        res.writeHead(405).end();
        return;
      }
      const origin = req.headers.origin;
      if (origin && (!/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(origin)
        || new URL(origin).host !== req.headers.host)) {
        res.writeHead(403).end();
        return;
      }
      try {
        const chunks: Buffer[] = [];
        let length = 0;
        for await (const chunk of req) {
          length += chunk.length;
          if (length > maxBodyBytes) {
            res.writeHead(413).end();
            return;
          }
          chunks.push(chunk);
        }
        const response = await design(Buffer.concat(chunks).toString(), ZHIPU_API_KEY, ZHIPU_MODEL, trial);
        res.writeHead(response.status, { 'Content-Type': 'application/json' }).end(await response.text());
      } catch {
        res.writeHead(500).end();
      }
    });
  };
  return { name: 'local-designer', configureServer: configure, configurePreviewServer: configure };
}

export default defineConfig(({ mode }) => ({
  plugins: [react(), localDesigner(mode)],
  // Legacy VITE_* credentials must stay out of import.meta.env, including in dependencies.
  envPrefix: 'PUBLIC_',
  server: { fs: { deny: ['.env', '.env.*', '*.{crt,pem}', '**/.netlify/**', '**/.git/**'] } },
  optimizeDeps: { exclude: ['lucide-react'] },
  base: '/table-configurator/',
}));
