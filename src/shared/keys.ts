/** API keys typed in Settings → Keys, each person their own: Décroche provides none. */
export const CORE_KEYS = ['ANTHROPIC_API_KEY', 'OPENAI_API_KEY'] as const;

export interface KeyState {
  /** The name of its environment variable */
  name: string;
  /** Typed into the app, given by the server, or missing */
  from: 'app' | 'server' | null;
  /** The last characters, to recognise it. Never the key. */
  hint: string;
}
