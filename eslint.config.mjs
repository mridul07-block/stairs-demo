import comments from '@eslint-community/eslint-plugin-eslint-comments/configs';
import js from '@eslint/js';
import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';
import { defineConfig } from 'eslint/config';
import security from 'eslint-plugin-security';
import globals from 'globals';
import tseslint from 'typescript-eslint';

const TS_FILES = ['**/*.ts', '**/*.tsx', '**/*.mts', '**/*.cts'];

export default defineConfig(
  {
    ignores: [
      '**/node_modules/**',
      '.next/**',
      'coverage/**',
      'next-env.d.ts',
      'docs/**',
      'supabase/**',
      '.claude/**',
      '.gstack/**',
    ],
  },
  { linterOptions: { reportUnusedDisableDirectives: 'error' } },
  js.configs.recommended,
  security.configs.recommended,
  comments.recommended,
  nextCoreWebVitals,
  {
    files: TS_FILES,
    extends: [tseslint.configs.strictTypeChecked],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
    rules: {
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      '@typescript-eslint/restrict-template-expressions': ['error', { allowNumber: true }],
    },
  },
  {
    // eslint-config-next sets a Babel parser for JavaScript files; use the TypeScript parser
    // (without type information) so ESLint 10's scope manager API is available.
    files: ['**/*.js', '**/*.jsx', '**/*.mjs', '**/*.cjs'],
    languageOptions: { parser: tseslint.parser, globals: globals.node },
  },
  {
    // Only src/db opens database connections; everything else asks it for one.
    files: ['src/**/*.{ts,tsx}'],
    ignores: ['src/db/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'postgres', message: 'Only src/db opens database connections.' },
            {
              name: 'drizzle-orm/postgres-js',
              message: 'Only src/db opens database connections.',
            },
          ],
          patterns: [
            { group: ['@/db/client'], message: 'Import the database from @/db, not its client.' },
          ],
        },
      ],
    },
  },
  {
    // Screens and routes use a module only through its index.ts, so each module keeps one front
    // door. The one other way in is its actions.ts: browser code may import server actions, and
    // only those. Inside a module, files import each other by relative path.
    files: ['src/app/**/*.{ts,tsx}', 'src/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'postgres', message: 'Only src/db opens database connections.' },
            {
              name: 'drizzle-orm/postgres-js',
              message: 'Only src/db opens database connections.',
            },
          ],
          patterns: [
            { group: ['@/db/client'], message: 'Import the database from @/db, not its client.' },
            {
              group: ['@/modules/*/*', '!@/modules/*/actions'],
              message:
                'Import a module through its index (@/modules/<name>) or its server actions (@/modules/<name>/actions).',
            },
          ],
        },
      ],
    },
  },
  {
    rules: {
      eqeqeq: ['error', 'always'],
      // Every disable comment must say why.
      '@eslint-community/eslint-comments/require-description': 'error',
      '@eslint-community/eslint-comments/no-unlimited-disable': 'error',
      // Flags every obj[key] lookup; too many false positives to be useful.
      'security/detect-object-injection': 'off',
    },
  },
);
