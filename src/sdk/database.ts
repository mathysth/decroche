/**
 * The database, for the server side of a module: the core's tables and what goes with Drizzle. Apart from
 * `sdk/server.ts`, so that `schema.ts` files can be read by `pnpm db:generate` without starting the app. The
 * operators (`eq`, `and`, `desc`…) come straight from `drizzle-orm`.
 */
export * from '../server/db/schema/index.js';
export * from '../server/db/functions.js';
