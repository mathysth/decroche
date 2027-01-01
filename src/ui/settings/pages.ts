/** Settings pages, by topic; module pages slot in after the page they name */
import { computed } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter } from '../../shared/layout';
import type { SectionEntry, SectionGroup } from '../layout/layout';
import { moduleSettingsPages } from '../modules/registry';

export const SETTINGS_ROOT = '/settings';
const CORE: SectionGroup[] = [
  {
    items: [
      {
        to: '/settings/profile',
        label: tr('My account'),
        words: tr('password language french'),
      },
      {
        to: '/settings/accounts',
        label: tr('Team'),
        adminOnly: true,
        words: tr('accounts users salespeople admins'),
      },
    ],
  },
  {
    title: tr('Clients'),
    items: [
      {
        to: '/settings/statuses',
        label: tr('Steps and statuses'),
        adminOnly: true,
        words: tr('journey pipeline colours columns'),
      },
      { to: '/settings/tags', label: tr('Labels'), adminOnly: true, words: 'tags' },
      {
        to: '/settings/products',
        label: tr('What you sell'),
        adminOnly: true,
        words: tr('products catalogue prices fields to fill in'),
      },
      {
        to: '/settings/do-not-contact',
        label: tr('Do not contact'),
        adminOnly: true,
        words: tr('blocklist opt-out unsubscribe'),
      },
      {
        to: '/settings/deleted-clients',
        label: tr('Deleted clients'),
        words: tr('trash bin recover restore'),
      },
    ],
  },
  {
    title: tr('Emails'),
    items: [
      {
        to: '/settings/outbox',
        label: tr('Automatic sending'),
        words: tr('sequences follow-ups scheduled pause delays test mode'),
      },
      {
        to: '/settings/mailboxes',
        label: tr('Sending mailboxes'),
        adminOnly: true,
        words: tr('smtp imap addresses sender'),
      },
    ],
  },
  {
    title: tr('Artificial intelligence'),
    items: [
      {
        to: '/settings/business',
        label: tr('My business'),
        adminOnly: true,
        words: tr('business company offer target trade signature'),
      },
      {
        to: '/settings/instructions',
        label: tr('Instructions'),
        adminOnly: true,
        words: tr('prompts tone scripts'),
      },
      {
        to: '/settings/models',
        label: tr('Models and budget'),
        adminOnly: true,
        words: tr('claude openai spending cost currency minimum score api keys'),
      },
    ],
  },
  {
    title: tr('App'),
    items: [
      {
        to: '/settings/modules',
        label: tr('Modules'),
        adminOnly: true,
        words: tr('extensions plugins connect add feature'),
      },
      {
        to: '/settings/layout',
        label: tr('Menu, tabs and blocks'),
        words: tr('spaces order sort rename hide customise layout'),
      },
      {
        to: '/settings/journal',
        label: tr('Journal'),
        adminOnly: true,
        words: tr('history log who did what deletions sales contracts'),
      },
      {
        to: '/settings/data',
        label: tr('Backups and export'),
        adminOnly: true,
        words: tr('database download restore'),
      },
    ],
  },
];

const keyed = <T extends SectionEntry>(page: T) => ({
  ...page,
  key: page.to.slice(SETTINGS_ROOT.length + 1),
});
/** A page whose neighbor does not exist goes to the end of the last group */
export const settingsPages = computed<SectionGroup[]>(() => {
  let waiting = moduleSettingsPages.value.map(keyed);
  return CORE.map(({ title, items }, at) => {
    const own = items.map(keyed);
    const here = new Set(own.map(({ key }) => key));
    const mine: typeof waiting = [];
    // A module page may follow another one: we go over again as long as some keep arriving
    for (let found = true; found;) {
      const next = waiting.filter(
        ({ after = [] }) => at === CORE.length - 1 || [after].flat().some((key) => here.has(key)),
      );
      found = next.length > 0;
      for (const page of next) here.add(page.key);
      mine.push(...next);
      waiting = waiting.filter((page) => !next.includes(page));
    }
    return { title, items: insertAfter<SectionEntry & { key: string }>(own, mine) };
  });
});
