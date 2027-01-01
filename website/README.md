# The module guide, as a website

```bash
pnpm install
pnpm dev      # http://localhost:4391
pnpm build    # into build/, refuses a broken link
```

- The pages are in `../docs/modules`. Edit them there: the site and coding assistants read the same ones.
- Colours and fonts come from `../src/ui/styles/tokens.css`. Change the look of the app and the site follows.
- `src/pages/index.jsx`: the home page. `src/components/Switchboard.jsx`: the small app where you plug in modules.
- `static/word.svg`: the logo, drawn from `../src/ui/brand/word.ts`.

This project stands apart: it has its own packages, and the app runs without it. It is not online yet. Before putting it online,
change `url` in `docusaurus.config.mjs`.
