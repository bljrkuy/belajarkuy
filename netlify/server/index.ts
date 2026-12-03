import type { Config } from '@netlify/server';
import { onShutdown } from '@netlify/server';
import { closeCommunitySockets, createApiServer } from '../../server/app.ts';

// BelajarKuy API on Netlify: Express routes protected by Firebase ID tokens plus
// the community WebSocket hub. The static Vite build in dist/ serves everything else.
const server = createApiServer();

onShutdown(async ({ drained }) => {
  closeCommunitySockets(1012, 'Server restarting');
  await drained;
});

server.listen(Number(process.env.PORT) || 3000);

export const config: Config = {
  path: ['/api/*', '/ws/*'],
};
