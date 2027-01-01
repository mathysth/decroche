/** Writing an added source: its words on screen, and what is read in a response. Pure, tested. */
import { tr } from '../../../../../../sdk/ui';
import {
  type FieldMapping,
  type FieldPath,
  type FoundList,
  OWN_FIELDS,
  type OwnField,
  type OwnSourceConfig,
  pathKey,
  type Variable,
  VARIABLES,
  variablesIn,
} from '../../../../shared/own-sources';

export const FIELD_NAMES: Record<OwnField, string> = {
  name: tr('Nom'),
  website: tr('Site'),
  phone: tr('Téléphone'),
  email: tr('E-mail'),
  address: tr('Adresse'),
  postcode: tr('Code postal'),
  city: tr('Ville'),
  country: tr('Pays'),
  latitude: tr('Latitude'),
  longitude: tr('Longitude'),
  category: tr('Activité'),
  siret: tr('SIRET'),
  url: tr('Page de sa fiche'),
  externalId: tr('Identifiant'),
};
export const VARIABLE_NAMES: Record<Variable, string> = {
  query: tr('mot cherché'),
  city: tr('ville'),
  country: tr('pays (FR)'),
  lat: tr('latitude'),
  lng: tr('longitude'),
  radius: tr('rayon en mètres'),
  radius_km: tr('rayon en km'),
  limit: tr('fiches par page'),
  page: tr('numéro de page'),
  offset: tr('fiches à passer'),
};

export const blankConfig = (): OwnSourceConfig => ({
  url: '',
  method: 'GET',
  body: '',
  auth: { place: 'none', name: '' },
  listPath: [],
  mapping: {},
  firstPage: 1,
  pageSize: 50,
  maxPages: 3,
});

/** Variables present in the request, in the order they are offered */
export function usedVariables({ url, method, body }: OwnSourceConfig): Set<Variable> {
  const written = variablesIn(method === 'POST' ? `${url} ${body}` : url);
  return new Set(VARIABLES.filter((name) => written.includes(name)));
}

const has = ({ fields }: FoundList, path: FieldPath | undefined): boolean =>
  !!path && fields.some((field) => pathKey(field.path) === pathKey(path));

/** After a test run: keep what was chosen if the response still contains it, otherwise what we think we recognised */
export function readAnswer(
  lists: readonly FoundList[],
  { listPath, mapping }: Pick<OwnSourceConfig, 'listPath' | 'mapping'>,
): Pick<OwnSourceConfig, 'listPath' | 'mapping'> | null {
  const same = lists.find((list) => pathKey(list.path) === pathKey(listPath));
  if (same && has(same, mapping.name)) return { listPath, mapping };
  const [first] = lists;
  return first ? { listPath: first.path, mapping: { ...first.mapping } } : null;
}

/** What this response field fills in */
export const meaningsOf = (mapping: FieldMapping, path: FieldPath): OwnField[] =>
  OWN_FIELDS.filter((field) => mapping[field] && pathKey(mapping[field]) === pathKey(path));

/** One click selects, a second one removes */
export function toggled(mapping: FieldMapping, field: OwnField, path: FieldPath): FieldMapping {
  const { [field]: before, ...rest } = mapping;
  return before && pathKey(before) === pathKey(path) ? rest : { ...rest, [field]: path };
}

/** Useful for searches, unreadable in a preview: they can be seen in the field list */
const UNSEEN: readonly OwnField[] = ['latitude', 'longitude', 'externalId'];
/** The first records, as they will be kept: one column per chosen item */
export function previewOf(list: FoundList, mapping: FieldMapping, rows: number) {
  const columns = OWN_FIELDS.flatMap((field) => {
    const path = UNSEEN.includes(field) ? undefined : mapping[field];
    const found = path && list.fields.find((one) => pathKey(one.path) === pathKey(path));
    return found ? [{ field, values: found.values }] : [];
  });
  return {
    columns: columns.map(({ field }) => field),
    rows: Array.from({ length: Math.min(rows, list.fields[0]?.values.length ?? 0) }, (_, at) =>
      columns.map(({ values }) => values[at] ?? null),
    ),
  };
}

/** Those we recognised first, otherwise they get lost in a long response */
export const sortedFields = ({ fields, mapping }: FoundList): FoundList['fields'] =>
  [...fields].sort(
    (a, b) =>
      Number(meaningsOf(mapping, b.path).length > 0) -
      Number(meaningsOf(mapping, a.path).length > 0),
  );
