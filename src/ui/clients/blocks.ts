/** Blocks of a client's “Business” page: those of the core and those of the enabled modules */
import { computed, type Component } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter, type Placed } from '../../shared/layout';
import { visible } from '../layout/arrangement';
import { hasLeadBlocks, leadCards } from '../modules/registry';

export interface InfoBlock extends Placed {
  /** Short: at the bottom of the previous card rather than in its own */
  joins?: boolean;
  /** A module's block; without it, DetailsPanel draws it */
  component?: Component;
}

const CORE: InfoBlock[] = [
  { key: 'contact', label: tr('Coordonnées') },
  { key: 'follow-up', label: tr('Suivi commercial') },
  { key: 'photos', label: tr('Ses photos') },
  { key: 'company', label: tr('Son entreprise'), joins: true },
  { key: 'website', label: tr('Ce que j’ai lu sur son site'), joins: true },
];
/** Blocks described by modules, with no interface of their own: they have their own cards */
export const DESCRIBED = 'described';

export const infoBlocks = computed<InfoBlock[]>(() => [
  ...insertAfter(CORE, leadCards.value),
  ...(hasLeadBlocks.value ? [{ key: DESCRIBED, label: tr('Blocs des modules') }] : []),
]);

/** One card per block, the shortest at the bottom of the previous one */
export function cardsOf(blocks: readonly InfoBlock[]): InfoBlock[][] {
  const cards: InfoBlock[][] = [];
  for (const block of blocks) {
    const last = cards.at(-1);
    if (block.joins && last && last[0]!.key !== DESCRIBED) last.push(block);
    else cards.push([block]);
  }
  return cards;
}
export const infoCards = computed(() => cardsOf(visible('lead-blocks', infoBlocks.value)));
