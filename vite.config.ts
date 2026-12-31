import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vitest/config';

const serverPort = Number(process.env.PORT ?? 4310);

export default defineConfig({
  plugins: [vue()],
  build: { outDir: 'dist/ui', emptyOutDir: true },
  server: {
    host: '127.0.0.1',
    port: 5174,
    proxy: { '/api': { target: `http://127.0.0.1:${serverPort}` } },
  },
  test: {
    include: ['src/**/*.spec.ts'],
    environment: 'node',
  },
});
