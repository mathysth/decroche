/** Traductions apportées par les modules : `src/modules/<id>/ui/locales/en.ts` suffit, rien n'est à inscrire ici */
interface ModuleTexts {
  /** Textes de ses écrans */
  en?: Readonly<Record<string, string>>;
  /** Messages de son serveur et textes de son manifeste */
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
