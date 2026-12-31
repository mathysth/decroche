/** Blocs de la page « Établissement » d'un client : ceux du noyau et ceux des modules allumés */
import { computed, type Component } from 'vue';

import { tr } from '../../shared/i18n';
import { insertAfter, type Placed } from '../../shared/layout';
import { visible } from '../layout/arrangement';
import { hasLeadBlocks, leadCards } from '../modules/registry';

export interface InfoBlock extends Placed {
  /** Court : au bas de la carte d'avant plutôt que dans la sienne */
  joins?: boolean;
  /** Bloc d'un module ; sans lui, DetailsPanel le dessine */
  component?: Component;
}

const CORE: InfoBlock[] = [
  { key: 'contact', label: tr('Coordonnées') },
  { key: 'follow-up', label: tr('Suivi commercial') },
  { key: 'photos', label: tr('Ses photos') },
  { key: 'company', label: tr('Son entreprise'), joins: true },
  { key: 'website', label: tr('Ce que j’ai lu sur son site'), joins: true },
];
/** Blocs décrits par les modules, sans interface à eux : ils ont leurs propres cartes */
export const DESCRIBED = 'described';

export const infoBlocks = computed<InfoBlock[]>(() => [
  ...insertAfter(CORE, leadCards.value),
  ...(hasLeadBlocks.value ? [{ key: DESCRIBED, label: tr('Blocs des modules') }] : []),
]);

/** Une carte par bloc, les plus courts au bas de celle d'avant */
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
