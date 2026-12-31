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

/** Sans session, seule la page de connexion est montée (ni routeur, ni appels à l'API) */
async function start(): Promise<void> {
  let state: AuthState;
  try {
    state = await api.get<AuthState>('/auth/state');
  } catch {
    // Pendant une mise en ligne, par exemple : la session est peut-être encore bonne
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
