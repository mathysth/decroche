/** Finds the module screens: a folder with `ui/index.ts` is enough, nothing to register elsewhere */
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
          : `its interface says it is called “${module?.id}”`;
      if (!problem) return [module];
      console.error(`Module “${folder}” ignored: ${problem}`);
      return [];
    }),
  );
}
