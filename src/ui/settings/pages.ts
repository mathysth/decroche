/** Pages de Réglages, par sujet ; celles des modules se glissent après la page qu'elles nomment */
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
        label: tr('Mon compte'),
        words: tr('mot de passe langue anglais'),
      },
      {
        to: '/settings/accounts',
        label: tr('Équipe'),
        adminOnly: true,
        words: tr('comptes utilisateurs commerciaux administrateurs'),
      },
    ],
  },
  {
    title: tr('Clients'),
    items: [
      {
        to: '/settings/statuses',
        label: tr('Étapes et statuts'),
        adminOnly: true,
        words: tr('parcours couleurs colonnes'),
      },
      { to: '/settings/tags', label: tr('Étiquettes'), adminOnly: true, words: 'tags' },
      {
        to: '/settings/products',
        label: tr('Ce que tu vends'),
        adminOnly: true,
        words: tr('produits catalogue prix champs à remplir'),
      },
      {
        to: '/settings/do-not-contact',
        label: tr('Ne plus contacter'),
        adminOnly: true,
        words: tr('liste noire opposition'),
      },
      {
        to: '/settings/deleted-clients',
        label: tr('Clients supprimés'),
        words: tr('corbeille récupérer restaurer'),
      },
    ],
  },
  {
    title: tr('E-mails'),
    items: [
      {
        to: '/settings/outbox',
        label: tr('Envois automatiques'),
        words: tr('séquences relances programmés pause délais mode essai'),
      },
      {
        to: '/settings/mailboxes',
        label: tr('Boîtes d’envoi'),
        adminOnly: true,
        words: tr('smtp imap adresses expéditeur'),
      },
    ],
  },
  {
    title: tr('Intelligence artificielle'),
    items: [
      {
        to: '/settings/business',
        label: tr('Mon activité'),
        adminOnly: true,
        words: tr('entreprise offre cible métier signature'),
      },
      {
        to: '/settings/instructions',
        label: tr('Instructions'),
        adminOnly: true,
        words: tr('prompts ton scripts'),
      },
      {
        to: '/settings/models',
        label: tr('Modèles et budget'),
        adminOnly: true,
        words: tr('claude openai dépenses coût monnaie note minimum clés api'),
      },
    ],
  },
  {
    title: tr('Application'),
    items: [
      {
        to: '/settings/modules',
        label: tr('Modules'),
        adminOnly: true,
        words: tr('extensions brancher ajouter fonction'),
      },
      {
        to: '/settings/layout',
        label: tr('Menu, onglets et blocs'),
        words: tr('espaces ordre ranger renommer cacher personnaliser disposition'),
      },
      {
        to: '/settings/journal',
        label: tr('Journal'),
        adminOnly: true,
        words: tr('historique qui a fait quoi suppressions ventes contrats'),
      },
      {
        to: '/settings/data',
        label: tr('Sauvegardes et export'),
        adminOnly: true,
        words: tr('base télécharger restaurer'),
      },
    ],
  },
];

const keyed = <T extends SectionEntry>(page: T) => ({
  ...page,
  key: page.to.slice(SETTINGS_ROOT.length + 1),
});
/** Une page dont la voisine n'existe pas va au bout du dernier groupe */
export const settingsPages = computed<SectionGroup[]>(() => {
  let waiting = moduleSettingsPages.value.map(keyed);
  return CORE.map(({ title, items }, at) => {
    const own = items.map(keyed);
    const here = new Set(own.map(({ key }) => key));
    const mine: typeof waiting = [];
    // Une page de module peut en suivre une autre : on repasse tant qu'il en arrive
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
