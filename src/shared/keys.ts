/** Clés d'API tapées dans Réglages → Clés, chacun la sienne : Décroche n'en fournit aucune. */
export const CORE_KEYS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'] as const;

export interface KeyState {
  /** Le nom de sa variable d'environnement */
  name: string;
  /** Tapée dans l'application, donnée par le serveur, ou absente */
  from: 'app' | 'server' | null;
  /** Les derniers caractères, pour la reconnaître. Jamais la clé. */
  hint: string;
}
