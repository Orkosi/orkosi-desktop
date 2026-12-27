import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';

export default [
  { ignores: ['dist/', 'release/', 'vendor/', 'node_modules/'] },
  js.configs.recommended,
  {
    files: [
      'src/main/**/*.{js,cjs}',
      'src/daemon/**/*.js',
      'src/preload/**/*.js',
      'test/*.js',
      'test/*.cjs',
      'test/transcripts/*.js',
      'scripts/**/*.cjs',
    ],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
    rules: { 'no-unused-vars': ['error', { argsIgnorePattern: '^_', caughtErrors: 'none' }] },
  },
  {
    // a preload runs in a page: it has the page's document beside Node's require
    files: ['src/preload/**/*.js'],
    languageOptions: { sourceType: 'commonjs', globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['scripts/**/*.mjs', 'test/e2e/**/*.mjs', '*.mjs'],
    languageOptions: { sourceType: 'module', globals: { ...globals.node, ...globals.browser } },
  },
  {
    files: ['src/renderer/**/*.{js,jsx}'],
    languageOptions: { sourceType: 'module', globals: globals.browser, parserOptions: { ecmaFeatures: { jsx: true } } },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^[A-Z]', caughtErrors: 'none' }],
    },
  },
];
