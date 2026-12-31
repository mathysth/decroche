/**
 * Module Assistant : répond à partir des données de l'application et prépare des actions. Il lit celles des autres modules
 * par leur point d'entrée `ai.tables`. Ses tables viennent des migrations du noyau, d'avant qu'il soit un module.
 */
import { defineServerModule } from '../../../sdk/server.js';
import { manifest } from '../shared/manifest.js';
import { routes } from './routes.js';

export default defineServerModule({ manifest, routes });
