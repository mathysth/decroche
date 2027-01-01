/**
 * The module guide. Its pages are in ../docs/modules, which coding assistants also read as they are; the colours and the
 * font come from the app (../src/ui/styles/tokens.css), so there is only one design to keep up.
 */
/** @type {import('@docusaurus/types').Config} */
export default {
  title: 'Décroche',
  tagline: 'Plug in what you need.',
  // To replace with the real address before putting it online
  url: 'http://localhost:4391',
  baseUrl: '/',
  favicon: 'favicon.svg',
  staticDirectories: ['static'],
  onBrokenLinks: 'throw',
  onBrokenAnchors: 'throw',
  markdown: { format: 'detect', hooks: { onBrokenMarkdownLinks: 'throw' } },
  future: { v4: true, faster: true },
  i18n: { defaultLocale: 'en', locales: ['en'] },
  presets: [
    [
      'classic',
      {
        docs: { path: '../docs/modules', routeBasePath: 'docs', sidebarPath: './sidebars.mjs' },
        blog: false,
        theme: { customCss: './src/css/custom.css' },
      },
    ],
  ],
  themes: [
    [
      '@easyops-cn/docusaurus-search-local',
      { docsDir: '../docs/modules', docsRouteBasePath: '/docs', indexBlog: false, hashed: true },
    ],
  ],
  themeConfig: {
    colorMode: { defaultMode: 'light', disableSwitch: true, respectPrefersColorScheme: false },
    navbar: {
      logo: { alt: 'Décroche', src: 'word.svg', width: 128, height: 25 },
      items: [
        { to: '/docs/quick-start', label: 'Your first module', position: 'left' },
        { to: '/docs/entry-points', label: 'Entry points', position: 'left' },
        { to: '/docs/communication', label: 'Modules together', position: 'left' },
        { to: '/docs/sources', label: 'Data sources', position: 'left' },
      ],
    },
    docs: { sidebar: { hideable: false } },
    tableOfContents: { minHeadingLevel: 2, maxHeadingLevel: 3 },
    prism: {
      theme: {
        plain: { color: 'var(--text)', backgroundColor: 'var(--sunken)' },
        styles: [
          { types: ['comment'], style: { color: 'var(--muted)' } },
          { types: ['string', 'inserted'], style: { color: 'var(--ok)' } },
          { types: ['number', 'boolean', 'constant'], style: { color: 'var(--warn)' } },
          { types: ['keyword', 'tag', 'selector'], style: { fontWeight: '650' } },
          { types: ['deleted'], style: { color: 'var(--danger)' } },
        ],
      },
      additionalLanguages: ['bash'],
    },
  },
};
