import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

export default defineConfig({
  plugins: [react()],
  // Same origin as the worker, so the session cookie is first-party and there is
  // no CORS. In production the worker serves these assets itself.
  server: {
    port: 5173,
    proxy: Object.fromEntries(
      ['/auth', '/sync', '/telegram', '/health'].map((path) => [
        path,
        { target: 'http://127.0.0.1:8787', changeOrigin: false },
      ]),
    ),
  },
  build: { target: 'es2022', sourcemap: true },
});
