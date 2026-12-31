/** Les sources qui viennent avec l'application, dans l'ordre où elles s'affichent. À importer pour son effet. */
import { foursquareSource } from './foursquare.js';
import { googleSource } from './google.js';
import { osmSource } from './osm.js';
import { overtureSource } from './overture.js';
import { OK, registerSource } from './registry.js';
import { sireneSource } from './sirene.js';

registerSource({
  id: 'claude',
  name: 'Recherche web IA',
  type: 'web',
  enabledByDefault: true,
  availability: () => OK,
  rank: {},
});
for (const source of [sireneSource, osmSource, overtureSource, foursquareSource, googleSource])
  registerSource(source);
