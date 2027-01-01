/**
 * What we know about each source: its name, what you find there, its price and its license. Shown in Settings →
 * Sources. The figures that depend on the settings (Google cap, price of a web search) are added by the page.
 */
import { moduleStatus, tr } from '../../../sdk/ui';
import type { BuiltinSourceId, DiscoverySourceId } from '../shared/types';

/** Short, readable name of a source, without assuming the AI provider */
export const SOURCE_NAMES: Record<BuiltinSourceId, string> = {
  claude: tr('AI web search'),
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
      tr('Removed source'));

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
      'The AI (Claude by Anthropic or ChatGPT by OpenAI) searches the internet the way you would: directories, websites, social media. It reads the pages, then checks each place. It’s the only source you pay for.',
    ),
    brings: tr(
      'The criteria it checked, with evidence, the contact details seen on the website and the columns you ask for',
    ),
    coverage: tr('Worldwide'),
    cost: 'paid',
    license: tr('Public web pages, cited one by one'),
  },
  sirene: {
    who: tr(
      'The official register of French companies, kept by Insee. It says whether a company exists and is active, but gives no phone or email.',
    ),
    brings: tr('Official name, SIRET, address, company active or closed'),
    coverage: tr('France'),
    cost: 'free',
    license: tr('Licence Ouverte 2.0 (Etalab), Insee Sirene'),
  },
  osm: {
    who: tr(
      'The free collaborative map, filled in by volunteers (the “Wikipedia of maps”). Venues and studios often have their website and phone on it.',
    ),
    brings: tr('Name, address, location, often website, phone and email'),
    coverage: tr('Worldwide'),
    cost: 'free',
    license: tr('ODbL 1.0, © OpenStreetMap contributors'),
  },
  overture: {
    who: tr(
      'A worldwide database of places published free of charge by Meta, Microsoft, Amazon and TomTom (the Overture Foundation). It includes places from Facebook and Bing Maps. It is not OpenStreetMap.',
    ),
    brings: tr('Name, category, address, location, website, phone'),
    coverage: tr('Worldwide'),
    cost: 'free',
    license: tr('CDLA Permissive 2.0 or ODbL depending on the data'),
  },
  foursquare: {
    who: tr(
      'Foursquare, the app that recommends places, has published its worldwide database free of charge (Foursquare Open Source Places). A free Hugging Face token is needed to read it.',
    ),
    brings: tr('Name, category, address, website, phone, email, closing date'),
    coverage: tr('Worldwide'),
    cost: 'free',
    license: tr('Apache 2.0, Foursquare OS Places'),
  },
  google: {
    who: tr(
      'Google Maps listings. Google doesn’t find new places here: it fills in a missing phone number or website, within Google’s free limit.',
    ),
    brings: tr('Missing phone and website, place closed'),
    coverage: tr('Worldwide'),
    cost: 'quota',
    license: tr('Google Maps Platform (Google terms of service)'),
  },
};
