/** @type {import('@docusaurus/plugin-content-docs').SidebarsConfig} */
export default {
  modules: [
    'index',
    'anatomy',
    'builder',
    'core',
    'no-code',
    'quick-start',
    'entry-points',
    'sources',
    {
      type: 'category',
      label: 'Build',
      collapsible: false,
      items: ['data', 'interface', 'communication', 'remote'],
    },
    {
      type: 'category',
      label: 'Examples',
      collapsible: false,
      items: ['tutorials/two-modules', 'tutorials/another-trade'],
    },
    'rules',
  ],
};
