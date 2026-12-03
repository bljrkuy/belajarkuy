import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import { app, createApiServer } from './server/app.ts';

// Standalone server for local development and container hosting (Fly.io/AI Studio).
// On Netlify the same API runs from netlify/server/index.ts.
const PORT = Number(process.env.PORT || 3000);

async function startServer() {
  const server = createApiServer();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`BelajarKuy server running at http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start BelajarKuy server:', err);
  process.exit(1);
});
