/** A client's tabs: those of the core and those of the enabled modules */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter, type Placed } from '../../shared/layout';
import { visible } from '../layout/arrangement';
import { leadPages } from '../modules/registry';

export interface LeadTab extends Placed {
  /** After /clients/12 */
  path: string;
  /** Page shown (ClientsView); null: the conversation */
  page: string | null;
}

const CORE: LeadTab[] = [
  { key: 'info', path: '', page: 'info', label: tr('Établissement') },
  { key: 'record', path: '/record', page: 'record', label: tr('Fiche') },
  { key: 'sales', path: '/sales', page: 'sales', label: tr('Ventes') },
  { key: 'discussion', path: '/discussion', page: null, label: tr('Discussion') },
  { key: 'notes', path: '/notes', page: 'notes', label: tr('Notes') },
];

export const leadTabs = computed<LeadTab[]>(() =>
  insertAfter(
    CORE,
    // The last one added goes first: we start from the end to keep the module order
    [...leadPages.value].reverse().map(({ path, label, after = 'record' }) => ({
      key: path,
      path: `/${path}`,
      page: path,
      label,
      after,
    })),
  ),
);
export const shownTabs = computed(() => visible('lead-tabs', leadTabs.value));
