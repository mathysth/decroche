# Le guide des modules, en site

```bash
pnpm install
pnpm dev      # http://localhost:4391
pnpm build    # dans build/, refuse un lien cassé
```

- Les pages sont dans `../docs/modules`. On les modifie là : le site et les assistants de code lisent les mêmes.
- Les couleurs et la police viennent de `../src/ui/styles/tokens.css`. Changer la charte de l'application change le site.
- `src/pages/index.jsx` : l'accueil. `src/components/Switchboard.jsx` : la petite application où l'on branche des modules.
- `static/word.svg` : le logo, tiré de `../src/ui/brand/word.ts`.

Le projet est à part : ses paquets ne sont pas ceux du monorepo. Il n'est en ligne nulle part. Avant de l'y mettre, change
`url` dans `docusaurus.config.mjs`.
