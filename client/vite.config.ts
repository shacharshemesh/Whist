import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const port = Number(process.env.PORT ?? 3000);

export default defineConfig({
  plugins: [react(), tailwindcss()],
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  server: {
    host: 'localhost',
    port,
    strictPort: true,
    // In development the game server listens one port up (see server/src/index.ts).
    proxy: { '/socket.io': { target: `http://localhost:${port + 1}`, ws: true } },
  },
});
