import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import sirv from 'sirv';
import { AppModule } from './app.module';

const prod = process.argv.includes('--prod');
const port = Number(process.env.PORT ?? 3000);
// Development stays on this computer. Production also accepts other devices on the network.
const host = prod ? (process.env.HOST ?? '0.0.0.0') : 'localhost';

/** The built client, with index.html for page addresses such as /room/ABCDE. */
function serveClient() {
  const dist = fileURLToPath(new URL('../../client/dist', import.meta.url));
  if (!existsSync(dist)) {
    console.error('The client is not built yet. Run "npm run build" first.');
    process.exit(1);
  }
  return sirv(dist, {
    single: true,
    etag: true,
    setHeaders: (res, path) => {
      // Built assets have a hash in their name, so they never change. Everything else is checked each time.
      res.setHeader('Cache-Control', path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache');
    },
  });
}

const app = await NestFactory.create(AppModule);
// On Ctrl+C or a stop signal, finish writing rooms to the database before exiting.
app.enableShutdownHooks();
// In development Vite serves the client on PORT and forwards sockets here, one port up.
if (prod) app.use(serveClient());
await app.listen(prod ? port : port + 1, host);
new Logger('Whist').log(`Open http://${host === '0.0.0.0' ? 'localhost' : host}:${port}`);
