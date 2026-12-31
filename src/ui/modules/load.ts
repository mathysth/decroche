/** Trouve les écrans des modules : un dossier avec `ui/index.ts` suffit, rien n'est à inscrire ailleurs */
import { linkProblem } from '../../shared/module-links';
import type { UiModule } from './types';
import { setUiModules } from './registry';

const found = import.meta.glob<UiModule>('../../modules/*/ui/index.ts', {
  eager: true,
  import: 'default',
});

export function loadUiModules(): void {
  setUiModules(
    Object.entries(found).flatMap(([path, module]) => {
      const folder = path.split('/').at(-3);
      const problem =
        module?.id === folder
          ? linkProblem(folder, Object.keys(module.services ?? {}))
          : `son interface dit s’appeler « ${module?.id} »`;
      if (!problem) return [module];
      console.error(`Module « ${folder} » ignoré : ${problem}`);
      return [];
    }),
  );
}
