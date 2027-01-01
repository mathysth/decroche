import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

const serverPort = Number(process.env.PORT ?? 4310);

export default defineConfig({
  plugins: [vue()],
  build: {
    outDir: 'dist/ui',
    emptyOutDir: true,
    // Two pages: the app, and the isolated one where modules written inside it run
    rollupOptions: { input: ['index.html', 'module-frame.html'] },
  },
  server: {
    host: '127.0.0.1',
    port: 5174,
    // The modules' isolated page has no origin: “null” must be able to load the code
    cors: { origin: ['null', /^http:\/\/(localhost|127\.0\.0\.1):\d+$/] },
    proxy: { '/api': { target: `http://127.0.0.1:${serverPort}` } },
  },
  test: {
    include: ['src/**/*.spec.ts', 'modules/**/*.spec.js'],
    environment: 'node',
    globalSetup: ['src/testing/global-setup.ts'],
    setupFiles: ['src/testing/setup.ts'],
  },
});
