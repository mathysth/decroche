/** Pages des modules : posées une fois au démarrage, et comme absentes quand leur module est éteint */
import type { Router } from 'vue-router';

import { isModuleOn, registeredUiModules } from './registry';
import type { SalesPage, SettingsPage } from './types';

/** « 12 » dans l'adresse est un identifiant */
const numbered = (params: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(params).map(([key, value]) => [
      key,
      /^\d+$/.test(String(value)) ? Number(value) : value,
    ]),
  );

export function addModuleRoutes(router: Router): void {
  for (const { id, routes = [], salesPages = [], settingsPages = [] } of registeredUiModules()) {
    const beforeEnter = () => isModuleOn(id) || '/clients';
    for (const route of routes) router.addRoute({ ...route, beforeEnter });
    const place = (section: 'sales' | 'settings', pages: readonly (SalesPage | SettingsPage)[]) => {
      for (const { to, label, adminOnly, component, children = [] } of pages) {
        router.addRoute(section, {
          path: to,
          component,
          meta: { title: label, adminOnly },
          beforeEnter,
        });
        for (const { path, title, props, component: child } of children)
          router.addRoute(section, {
            path: `${to}/${path}`,
            component: child,
            props: props ?? (({ params }) => numbered(params)),
            meta: { title, adminOnly },
            beforeEnter,
          });
      }
    };
    place('sales', salesPages);
    place('settings', settingsPages);
  }
}
