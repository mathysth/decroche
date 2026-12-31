/** Clés du module, relues à chaque usage : elles se changent dans l'application */
import { apiKey } from '../../../sdk/server.js';

export const env = {
  get googlePlacesApiKey() {
    return apiKey('GOOGLE_PLACES_API_KEY');
  },
  /** Jeton Hugging Face, pour la base ouverte de Foursquare */
  get fsqHfToken() {
    return apiKey('FSQ_HF_TOKEN');
  },
};
