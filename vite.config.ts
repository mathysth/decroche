import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

const serverPort = Number(process.env.PORT ?? 4310);

export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: 'dist/ui',
    emptyOutDir: true,
    // Deux pages : l'application, et celle, isolée, où tournent les modules écrits dedans
    rollupOptions: { input: ['index.html', 'module-frame.html'] },
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    // La page isolée des modules n'a pas d'origine : « null » doit pouvoir charger le code
    cors: { origin: ['null', /^http:\/\/(localhost|127\.0\.0\.1):\d+$/] },
    proxy: { '/api': { target: `http://127.0.0.1:${serverPort}` } },
  },
  test: {
    include: ['src/**/*.spec.ts', 'modules/**/*.spec.js'],
    environment: 'node',
    setupFiles: ['src/testing/data-dir.ts'],
  },
});
