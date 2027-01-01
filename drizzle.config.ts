import { defineConfig } from 'drizzle-kit';

/** `pnpm db:generate --name <what-changes>` compares these tables with the last migration and writes the next one */
export default defineConfig({
  dialect: 'sqlite',
  schema: ['./src/server/db/schema/index.ts', './src/modules/*/server/schema.ts'],
  out: './drizzle',
});
