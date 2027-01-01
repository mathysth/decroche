/** Translations brought by modules: `src/modules/<id>/ui/locales/en.ts` is enough, nothing to register here */
interface ModuleTexts {
  /** Texts of its screens */
  en?: Readonly<Record<string, string>>;
  /** Messages from its server and texts from its manifest */
  enServer?: Readonly<Record<string, string>>;
}

const found = Object.values(
  import.meta.glob<ModuleTexts>('../../modules/*/ui/locales/en.ts', { eager: true }),
);

export const moduleTexts: Record<string, string> = Object.assign({}, ...found.map(({ en }) => en));
export const moduleServerTexts: Record<string, string> = Object.assign(
  {},
  ...found.map(({ enServer }) => enServer),
);
