/** Module keys, read again on every use: they are changed in the application */
import { apiKey } from '../../../sdk/server.js';

export const env = {
  get googlePlacesApiKey() {
    return apiKey('GOOGLE_PLACES_API_KEY');
  },
  /** Hugging Face token, for the Foursquare open database */
  get fsqHfToken() {
    return apiKey('FSQ_HF_TOKEN');
  },
};
