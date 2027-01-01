/** The real server, on the throwaway database of `setup.ts` */
import type { AddressInfo } from 'node:net';

import { afterAll, beforeAll } from 'vitest';

import { createApp } from '../server/app.js';
import { setRegisteredModules } from '../server/modules/registered.js';
import { connectTrade } from '../server/modules/registry.js';
import type { ServerModule } from '../server/modules/types.js';
import { createAccount, login } from '../server/services/accounts/index.js';

export { runAsUser } from '../server/services/accounts/context.js';

/** `modules`: the ones being tried, enabled if they are at startup */
export function startApp(modules: readonly ServerModule[] = []) {
  setRegisteredModules(modules);
  connectTrade();
  const server = createApp().listen(0, '127.0.0.1');
  beforeAll(async () => {
    if (!server.listening) await new Promise((resolve) => server.once('listening', resolve));
  });
  afterAll(() => server.close());

  const signIn = async (role: 'admin' | 'sales') => {
    const email = `${role}@exemple.fr`;
    const password = 'un-long-mot-de-passe';
    await createAccount({ name: role, email, role, password });
    const { token, user } = await login(email, password, { ip: role, userAgent: null });
    const headers = { cookie: `decroche_session=${token}`, 'x-decroche': '1' };
    return { user, headers };
  };
  return {
    base: () => `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`,
    signIn,
  };
}
