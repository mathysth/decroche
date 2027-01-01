import { createApp } from 'vue';

import type { AuthState } from '../shared/accounts';
import App from './App.vue';
import { api } from './api';
import { loadLayout } from './layout/arrangement';
import { loadUiModules } from './modules/load';
import { loadEnabledModules } from './modules/registry';
import { addModuleRoutes } from './modules/routes';
import { router } from './router';
import { me } from './session';
import LoginView from './views/LoginView.vue';
import OfflineView from './views/OfflineView.vue';
import './styles/tokens.css';
import './styles/app.css';

/** Without a session, only the login page is mounted (no router, no API calls) */
async function start(): Promise<void> {
  let state: AuthState;
  try {
    state = await api.get<AuthState>('/auth/state');
  } catch {
    // During publishing, for example: the session may still be good
    createApp(OfflineView).mount('#app');
    return;
  }
  if (!state.user) {
    createApp(LoginView, { setupAllowed: state.setupAllowed }).mount('#app');
    return;
  }
  me.value = state.user;
  loadUiModules();
  try {
    await Promise.all([loadEnabledModules(), loadLayout()]);
  } catch {
    createApp(OfflineView).mount('#app');
    return;
  }
  addModuleRoutes(router);
  createApp(App).use(router).mount('#app');
}

void start();
