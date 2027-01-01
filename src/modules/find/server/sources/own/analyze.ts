/**
 * Reading an unknown response: where the list is, what each record contains, and which field looks like what. It is
 * only a suggestion, corrected in one click in the interface. Pure functions, tested in analyze.spec.ts.
 */
import { simplifyText } from '../../../../../sdk/server.js';
import {
  type FieldMapping,
  type FieldPath,
  type FoundList,
  type OwnField,
  pathKey,
} from '../../../shared/own-sources.js';
import { cleanText, plainValue, valueAt } from './values.js';

const MAX_LISTS = 5;
/** Records shown in the preview */
const SAMPLE = 5;
const MAX_FIELDS = 80;
const MAX_DEPTH = 5;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** All the record lists in the response */
function listsIn(answer: unknown): FieldPath[] {
  const found: FieldPath[] = [];
  const visit = (value: unknown, path: FieldPath) => {
    if (Array.isArray(value)) {
      if (value.some(isObject)) found.push(path);
      return;
    }
    if (!isObject(value) || path.length >= MAX_DEPTH) return;
    for (const [key, child] of Object.entries(value).slice(0, 100)) visit(child, [...path, key]);
  };
  visit(answer, []);
  return found;
}

/** Paths of everything readable in a record; for a list, the first item (both for a position) */
function fieldsOf(item: unknown): FieldPath[] {
  const paths: FieldPath[] = [];
  const visit = (value: unknown, path: FieldPath) => {
    if (Array.isArray(value)) {
      const position =
        value.length >= 2 && value.slice(0, 2).every((one) => typeof one === 'number');
      for (let i = 0; i < Math.min(value.length, position ? 2 : 1); i += 1)
        visit(value[i], [...path, String(i)]);
    } else if (isObject(value)) {
      if (path.length < MAX_DEPTH)
        for (const [key, child] of Object.entries(value).slice(0, 100))
          visit(child, [...path, key]);
    } else if (path.length) paths.push(path);
  };
  visit(item, []);
  return paths;
}

/** Common names of each thing, most reliable first, without spaces or accents */
const NAMES: Record<OwnField, readonly string[]> = {
  name: [
    'displayname',
    'businessname',
    'companyname',
    'nomcommercial',
    'nomentreprise',
    'nomsociete',
    'enseigne',
    'name',
    'nom',
    'nomcomplet',
    'raisonsociale',
    'nomraisonsociale',
    'denomination',
    'title',
    'titre',
    'company',
    'organization',
    'libelle',
    'label',
  ],
  website: [
    'website',
    'websiteurl',
    'siteweb',
    'siteinternet',
    'homepage',
    'site',
    'web',
    'domain',
    'url',
    'link',
  ],
  phone: [
    'phone',
    'phonenumber',
    'telephone',
    'tel',
    'internationalphonenumber',
    'mobile',
    'phones',
    'contactphone',
  ],
  email: ['email', 'emailaddress', 'mail', 'courriel', 'emails', 'contactemail'],
  address: [
    'address',
    'fulladdress',
    'formattedaddress',
    'adresse',
    'adressecomplete',
    'streetaddress',
    'street',
    'address1',
    'addressline1',
    'rue',
    'freeform',
    'geoadresse',
    'displayaddress',
  ],
  postcode: ['postcode', 'postalcode', 'codepostal', 'zipcode', 'zip', 'cp'],
  city: [
    'city',
    'ville',
    'commune',
    'town',
    'locality',
    'libellecommune',
    'nomcommune',
    'municipality',
  ],
  country: ['countrycode', 'country', 'pays'],
  latitude: ['latitude', 'lat'],
  longitude: ['longitude', 'lng', 'lon', 'long'],
  category: [
    'category',
    'categories',
    'categorie',
    'type',
    'activity',
    'activite',
    'secteur',
    'industry',
  ],
  siret: ['siret', 'numsiret', 'siretsiege'],
  url: ['permalink', 'publicurl', 'pageurl', 'htmlurl', 'detailurl', 'link', 'url'],
  externalId: ['id', 'uuid', 'placeid', 'externalid', 'identifiant', 'gid', 'slug', 'siret'],
};
const shorten = (step: string) => simplifyText(step).replace(/ /g, '');

const LOOKS: Partial<Record<OwnField, RegExp>> = {
  website: /^(https?:\/\/|www\.|[\w-]+(\.[\w-]+)*\.[a-z]{2,}(\/|$))/i,
  url: /^https?:\/\//i,
  email: /^\S+@\S+\.\S+$/,
  phone: /\d.*\d.*\d.*\d.*\d.*\d/,
  latitude: /^-?\d{1,2}([.,]\d+)?$/,
  longitude: /^-?\d{1,3}([.,]\d+)?$/,
  siret: /^\d{3}\s?\d{3}\s?\d{3}\s?\d{5}$/,
};

type Field = FoundList['fields'][number];
/** The field that looks most like what we are after: its name first, then the least deep */
function best(field: OwnField, fields: readonly Field[], taken: ReadonlySet<string>) {
  let winner: { path: FieldPath; score: number } | null = null;
  for (const { path, values } of fields) {
    if (taken.has(pathKey(path))) continue;
    const seen = values.filter((value) => value !== null);
    const look = LOOKS[field];
    if (seen.length === 0 || (look && !seen.some((value) => look.test(value)))) continue;
    const steps = path.filter((step) => !/^\d+$/.test(step)).map(shorten);
    const last = steps.at(-1) ?? '';
    const at = NAMES[field].indexOf(last);
    // “name: { text: … }”: the name is one level up
    const above = NAMES[field].indexOf(steps.at(-2) ?? '');
    const place =
      at >= 0 ? at : above >= 0 && /^(text|value|label|name|url)$/.test(last) ? above + 20 : -1;
    if (place < 0) continue;
    const score = place + path.length * 3;
    if (!winner || score < winner.score) winner = { path, score };
  }
  return winner?.path;
}

/** GeoJSON stores a position in a list, longitude first */
function geoJson(fields: readonly Field[]): FieldMapping {
  const of = (index: string) =>
    fields.find(
      ({ path }) => path.at(-1) === index && path.at(-2) === 'coordinates' && path.length >= 2,
    )?.path;
  const [longitude, latitude] = [of('0'), of('1')];
  return longitude && latitude ? { longitude, latitude } : {};
}

function propose(fields: readonly Field[]): FieldMapping {
  const mapping: FieldMapping = geoJson(fields);
  const taken = new Set<string>();
  // Order matters: “url” is first the site, then the record
  const order: OwnField[] = [
    'name',
    'email',
    'phone',
    'website',
    'siret',
    'latitude',
    'longitude',
    'postcode',
    'city',
    'country',
    'address',
    'category',
    'url',
  ];
  for (const field of order) {
    const path = mapping[field] ?? best(field, fields, taken);
    if (!path) continue;
    mapping[field] = path;
    taken.add(pathKey(path));
  }
  // A half-read position is useless
  if (!mapping.latitude || !mapping.longitude) {
    delete mapping.latitude;
    delete mapping.longitude;
  }
  // The SIRET can also serve as an identifier
  const id = best('externalId', fields, new Set());
  if (id) mapping.externalId = id;
  // With no recognized name, an email can be spotted by its shape
  if (!mapping.email) {
    const email = fields.find(({ values }) =>
      values.some((value) => LOOKS.email!.test(value ?? '')),
    );
    if (email) mapping.email = email.path;
  }
  return mapping;
}

export function analyze(answer: unknown): FoundList[] {
  const lists = listsIn(answer).map((path): FoundList => {
    const all = (valueAt(answer, path) as unknown[]).filter(isObject);
    const sample = all.slice(0, SAMPLE);
    const paths = new Map(sample.flatMap(fieldsOf).map((field) => [pathKey(field), field]));
    const fields = [...paths.values()].slice(0, MAX_FIELDS).map((field) => ({
      path: field,
      values: sample.map((item) => cleanText(plainValue(valueAt(item, field)), 160)),
    }));
    return { path, count: all.length, fields, mapping: propose(fields) };
  });
  // A response with a single record, no list
  if (lists.length === 0 && isObject(answer)) {
    const fields = fieldsOf(answer)
      .slice(0, MAX_FIELDS)
      .map((path) => ({ path, values: [cleanText(plainValue(valueAt(answer, path)), 160)] }));
    const mapping = propose(fields);
    if (mapping.name) return [{ path: [], count: 1, fields, mapping }];
  }
  const worth = ({ mapping, count }: FoundList) =>
    (mapping.name ? 100 : 0) + Object.keys(mapping).length * 10 + Math.min(count, 9);
  return lists.sort((a, b) => worth(b) - worth(a)).slice(0, MAX_LISTS);
}
