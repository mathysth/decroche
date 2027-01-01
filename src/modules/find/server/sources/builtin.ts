/** The sources that come with the application, in the order they are displayed. Import for its side effect. */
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
