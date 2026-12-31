/**
 * Ce qu'on sait de chaque source : son nom, ce qu'on y trouve, son prix et sa licence. Affiché dans Réglages →
 * Sources. Les chiffres qui dépendent des réglages (plafond de Google, prix d'une recherche sur le web) sont ajoutés par la
 * page.
 */
import { moduleStatus, tr } from '../../../sdk/ui';
import type { BuiltinSourceId, DiscoverySourceId } from '../shared/types';

/** Nom court et lisible d'une source, sans supposer le fournisseur d'IA */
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
/** Une source ajoutée garde le nom que tu lui as donné, même supprimée */
export const sourceName = (id: DiscoverySourceId): string =>
  isBuiltin(id)
    ? SOURCE_NAMES[id]
    : (moduleStatus<{ sources?: Record<string, string> }>('find')?.sources?.[id] ??
      tr('Source retirée'));

export interface ConnectorInfo {
  /** Qui la tient et ce qu'elle trouve, pour quelqu'un qui ne la connaît pas */
  who: string;
  /** Ce qu'elle dit d'un lieu, en quelques mots */
  brings: string;
  /** Pays couverts */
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
