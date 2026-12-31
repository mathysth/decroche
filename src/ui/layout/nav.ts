/** Le menu principal : les endroits du noyau et ceux des modules allumés */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter, type Placed } from '../../shared/layout';
import type { IconName } from '../components/Icon.vue';
import { navPages } from '../modules/registry';
import { visible } from './arrangement';

export interface NavItem extends Placed {
  to: string;
  icon: IconName;
  words?: string;
  busy?: () => string | null;
}

const CORE: NavItem[] = [
  {
    key: 'clients',
    to: '/clients',
    label: tr('Clients'),
    icon: 'message',
    words: tr('aujourd’hui à faire conversations'),
  },
  {
    key: 'agenda',
    to: '/agenda',
    label: tr('Agenda'),
    icon: 'calendar',
    words: tr('rendez-vous aujourd’hui demain semaine prévu'),
  },
  { key: 'sales', to: '/sales', label: tr('Ventes'), icon: 'euro' },
  { key: 'settings', to: '/settings', label: tr('Réglages'), icon: 'sliders' },
];

export const navItems = computed<NavItem[]>(() =>
  insertAfter(
    CORE,
    navPages.value
      .filter(({ shown }) => shown?.() ?? true)
      .map((page) => ({ after: 'sales', ...page, key: page.to.slice(1) })),
  ),
);
export const shownNav = computed(() => visible('nav', navItems.value));
