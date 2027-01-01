/**
 * What we know about each source: its name, what you find there, its price and its license. Shown in Settings →
 * Sources. The figures that depend on the settings (Google cap, price of a web search) are added by the page.
 */
import { moduleStatus, tr } from '../../../sdk/ui';
import type { BuiltinSourceId, DiscoverySourceId } from '../shared/types';

/** Short, readable name of a source, without assuming the AI provider */
export const SOURCE_NAMES: Record<BuiltinSourceId, string> = {
  claude: tr('Recherche web IA'),
  sirene: tr('Sirene'),
  osm: 'OpenStreetMap',
  overture: tr('Overture Maps'),
  foursquare: tr('Foursquare'),
  google: tr('Google Places'),
};
export const isBuiltin = (id: DiscoverySourceId): id is BuiltinSourceId =>
  Object.hasOwn(SOURCE_NAMES, id);
/** An added source keeps the name you gave it, even when deleted */
export const sourceName = (id: DiscoverySourceId): string =>
  isBuiltin(id)
    ? SOURCE_NAMES[id]
    : (moduleStatus<{ sources?: Record<string, string> }>('find')?.sources?.[id] ??
      tr('Source retirée'));

export interface ConnectorInfo {
  /** Who runs it and what it finds, for someone who doesn't know it */
  who: string;
  /** What it says about a place, in a few words */
  brings: string;
  /** Countries covered */
  coverage: string;
  cost: 'free' | 'paid' | 'quota';
  license: string;
}

export const CONNECTORS: Record<BuiltinSourceId, ConnectorInfo> = {
  claude: {
    who: tr(
      'L’IA (Claude d’Anthropic ou ChatGPT d’OpenAI) cherche sur internet comme tu le ferais : annuaires, sites, réseaux sociaux. Elle lit les pages, puis vérifie chaque lieu. C’est la seule source payante.',
    ),
    brings: tr(
      'Les critères vérifiés, avec leur preuve, les coordonnées vues sur le site et les colonnes que tu demandes',
    ),
    coverage: tr('Monde'),
    cost: 'paid',
    license: tr('Pages web publiques, citées une par une'),
  },
  sirene: {
    who: tr(
      'Le registre officiel des entreprises françaises, tenu par l’Insee. Il dit si une entreprise existe et est active, mais ne donne ni téléphone ni e-mail.',
    ),
    brings: tr('Nom officiel, SIRET, adresse, entreprise active ou fermée'),
    coverage: tr('France'),
    cost: 'free',
    license: tr('Licence Ouverte 2.0 (Etalab), Insee Sirene'),
  },
  osm: {
    who: tr(
      'La carte collaborative gratuite, remplie par des bénévoles (le « Wikipédia des cartes »). Les salles et studios y ont souvent leur site et leur téléphone.',
    ),
    brings: tr('Nom, adresse, position, souvent site, téléphone et e-mail'),
    coverage: tr('Monde'),
    cost: 'free',
    license: tr('ODbL 1.0, © contributeurs OpenStreetMap'),
  },
  overture: {
    who: tr(
      'Une base mondiale de lieux publiée gratuitement par Meta, Microsoft, Amazon et TomTom (la Fondation Overture). Elle reprend notamment les lieux de Facebook et de Bing Maps. Ce n’est pas OpenStreetMap.',
    ),
    brings: tr('Nom, catégorie, adresse, position, site, téléphone'),
    coverage: tr('Monde'),
    cost: 'free',
    license: tr('CDLA Permissive 2.0 ou ODbL selon la donnée'),
  },
  foursquare: {
    who: tr(
      'L’appli de recommandation de lieux Foursquare a publié gratuitement sa base mondiale (Foursquare Open Source Places). Il faut un jeton Hugging Face gratuit pour la lire.',
    ),
    brings: tr('Nom, catégorie, adresse, site, téléphone, e-mail, date de fermeture'),
    coverage: tr('Monde'),
    cost: 'free',
    license: tr('Apache 2.0, Foursquare OS Places'),
  },
  google: {
    who: tr(
      'Les fiches Google Maps. Google ne trouve pas de nouveaux lieux ici : il complète un lieu à qui il manque le téléphone ou le site, dans la limite gratuite de Google.',
    ),
    brings: tr('Téléphone et site manquants, lieu fermé'),
    coverage: tr('Monde'),
    cost: 'quota',
    license: tr('Google Maps Platform (conditions de service Google)'),
  },
};
