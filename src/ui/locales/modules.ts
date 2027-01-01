/** Translations brought by modules: `src/modules/<id>/ui/locales/fr.ts` is enough, nothing to register here */
interface ModuleTexts {
  /** Texts of its screens */
  fr?: Readonly<Record<string, string>>;
  /** Messages from its server and texts from its manifest */
  frServer?: Readonly<Record<string, string>>;
}

const found = Object.values(
  import.meta.glob<ModuleTexts>('../../modules/*/ui/locales/fr.ts', { eager: true }),
);

export const moduleTexts: Record<string, string> = Object.assign({}, ...found.map(({ fr }) => fr));
export const moduleServerTexts: Record<string, string> = Object.assign(
  {},
  ...found.map(({ frServer }) => frServer),
);
