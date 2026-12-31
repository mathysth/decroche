/** Variables d'environnement du module : le noyau ne les connaît pas */
const read = (name: string): string | undefined => process.env[name]?.trim() || undefined;

export const env = {
  googlePlacesApiKey: read('GOOGLE_PLACES_API_KEY'),
  /** Jeton Hugging Face, pour la base ouverte de Foursquare */
  fsqHfToken: read('FSQ_HF_TOKEN'),
};
