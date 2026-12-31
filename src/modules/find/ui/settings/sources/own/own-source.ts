/** L'écriture d'une source ajoutée : ses mots à l'écran, et ce qu'on lit dans une réponse. Pur, testé. */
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

/** Variables présentes dans la demande, dans l'ordre où on les propose */
export function usedVariables({ url, method, body }: OwnSourceConfig): Set<Variable> {
  const written = variablesIn(method === 'POST' ? `${url} ${body}` : url);
  return new Set(VARIABLES.filter((name) => written.includes(name)));
}

const has = ({ fields }: FoundList, path: FieldPath | undefined): boolean =>
  !!path && fields.some((field) => pathKey(field.path) === pathKey(path));

/** Après un essai : on garde ce qui était choisi si la réponse le contient encore, sinon ce qu'on a cru reconnaître */
export function readAnswer(
  lists: readonly FoundList[],
  { listPath, mapping }: Pick<OwnSourceConfig, 'listPath' | 'mapping'>,
): Pick<OwnSourceConfig, 'listPath' | 'mapping'> | null {
  const same = lists.find((list) => pathKey(list.path) === pathKey(listPath));
  if (same && has(same, mapping.name)) return { listPath, mapping };
  const [first] = lists;
  return first ? { listPath: first.path, mapping: { ...first.mapping } } : null;
}

/** Ce que ce champ de la réponse remplit */
export const meaningsOf = (mapping: FieldMapping, path: FieldPath): OwnField[] =>
  OWN_FIELDS.filter((field) => mapping[field] && pathKey(mapping[field]) === pathKey(path));

/** Un clic choisit, un deuxième enlève */
export function toggled(mapping: FieldMapping, field: OwnField, path: FieldPath): FieldMapping {
  const { [field]: before, ...rest } = mapping;
  return before && pathKey(before) === pathKey(path) ? rest : { ...rest, [field]: path };
}

/** Utiles aux recherches, illisibles dans un aperçu : on les voit dans la liste des champs */
const UNSEEN: readonly OwnField[] = ['latitude', 'longitude', 'externalId'];
/** Les premières fiches, telles qu'elles seront gardées : une colonne par chose choisie */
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

/** Ceux qu'on a reconnus d'abord, sinon ils se perdent dans une longue réponse */
export const sortedFields = ({ fields, mapping }: FoundList): FoundList['fields'] =>
  [...fields].sort(
    (a, b) =>
      Number(meaningsOf(mapping, b.path).length > 0) -
      Number(meaningsOf(mapping, a.path).length > 0),
  );
