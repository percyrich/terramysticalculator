import js from '@eslint/js';
import prettierConfig from 'eslint-config-prettier';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const forbidCodeExtensionsOnRelativeImports = {
  'no-restricted-syntax': [
    'error',
    {
      selector: 'ImportDeclaration[source.value=/^\\.\\.?\\/.*\\.(js|jsx|ts|tsx)$/]',
      message: 'Omit ".js"/".ts"/".tsx" extensions on relative imports.',
    },
    {
      selector: 'ExportNamedDeclaration[source.value=/^\\.\\.?\\/.*\\.(js|jsx|ts|tsx)$/]',
      message: 'Omit ".js"/".ts"/".tsx" extensions on relative re-exports.',
    },
    {
      selector: 'ExportAllDeclaration[source.value=/^\\.\\.?\\/.*\\.(js|jsx|ts|tsx)$/]',
      message: 'Omit ".js"/".ts"/".tsx" extensions on relative re-exports.',
    },
  ],
};

export default tseslint.config(
  {
    ignores: [
      'dist/**',
      'node_modules/**',
      'playwright-report/**',
      'test-results/**',
      '.oracle-cache/**',
      '.cloudflare/**',
      'src/art/asset-manifest.ts',
    ],
  },

  js.configs.recommended,
  ...tseslint.configs.recommended,

  {
    files: ['**/*.{ts,tsx,js,mjs}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.es2022,
      },
    },
    rules: {
      ...forbidCodeExtensionsOnRelativeImports,
      '@typescript-eslint/consistent-type-imports': [
        'error',
        { prefer: 'type-imports', fixStyle: 'inline-type-imports' },
      ],
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
    },
  },

  // Pure rules engine: strictly framework-agnostic and DOM-free
  {
    files: ['src/core/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: '`src/core/` must remain framework-agnostic.' },
            { name: 'react-dom', message: '`src/core/` must remain framework-agnostic.' },
          ],
          patterns: [
            {
              group: ['@ui/*', '@art/*', '@store/*', '@storage/*', '@convert/*'],
              message: '`src/core/` must not depend on UI, art, store, storage, or convert layers.',
            },
          ],
        },
      ],
    },
  },

  // Pure game converter: depends only on @core/*, strictly framework-agnostic and DOM-free
  {
    files: ['src/convert/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'react', message: '`src/convert/` must remain framework-agnostic.' },
            { name: 'react-dom', message: '`src/convert/` must remain framework-agnostic.' },
          ],
          patterns: [
            {
              group: ['@ui/*', '@art/*', '@store/*', '@storage/*'],
              message: '`src/convert/` may only depend on `@core/*`.',
            },
          ],
        },
      ],
    },
  },

  // Browser + React layers
  {
    files: [
      'src/ui/**/*.{ts,tsx}',
      'src/store/**/*.{ts,tsx}',
      'src/storage/**/*.ts',
      'src/art/**/*.ts',
      'src/main.tsx',
    ],
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    plugins: {
      'react-hooks': reactHooks,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
    },
  },

  // Node scripts, configs, and E2E tests
  {
    files: ['**/*.config.{js,ts,mjs}', 'eslint.config.js', 'scripts/**/*.mjs', 'e2e/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
  },

  prettierConfig,
);
