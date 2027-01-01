// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/node_modules/**', 'website/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'warn',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
  {
    // Queries are written with Drizzle. The steps from before it, and the assistant's copy of the data, stay in SQL.
    files: ['src/**/*.ts'],
    ignores: [
      'src/**/*.spec.ts',
      'src/server/db/index.ts',
      'src/server/db/migrations.ts',
      'src/server/db/english-values.ts',
      'src/server/modules/migrations.ts',
      'src/modules/builder/server/migrate-*.ts',
      'src/modules/assistant/server/tables.ts',
    ],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'CallExpression[callee.property.name="prepare"][arguments.length>0]',
          message: 'Write this query with Drizzle: docs/modules/data.md#queries',
        },
        {
          selector:
            'CallExpression[callee.property.name=/^(all|get|run|values)$/] > TaggedTemplateExpression[tag.name="sql"]',
          message:
            'Write the whole query with Drizzle; `sql` is only for a small expression in it.',
        },
      ],
    },
  },
  {
    files: ['**/*.mjs'],
    languageOptions: {
      globals: { console: 'readonly', process: 'readonly', URL: 'readonly', Buffer: 'readonly' },
    },
  },
  {
    // The code of a module's pages runs in the browser
    files: ['modules/**/*.js'],
    languageOptions: {
      globals: {
        document: 'readonly',
        setTimeout: 'readonly',
        clearTimeout: 'readonly',
        setInterval: 'readonly',
        clearInterval: 'readonly',
      },
    },
  },
);
