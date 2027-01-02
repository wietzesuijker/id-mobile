// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

const spaced = 'Requests go through src/api, which spaces them out and sorts the failures.';
const lookbehind = 'Safari before 16.4 cannot read a lookbehind, and the whole app then fails to start.';
const plainText = {
  name: 'react-native',
  importNames: ['Text'],
  message: 'Use T from src/ui/primitives, which sets the font, the size and the colour.',
};

module.exports = defineConfig([
  expoConfig,
  {
    ignores: ['dist/*', 'android/*', 'ios/*', 'public/*'],
  },
  {
    files: ['src/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': ['error', { paths: [plainText, { name: 'expo/fetch', message: spaced }] }],
      'no-restricted-syntax': [
        'error',
        { selector: 'Literal[regex.pattern=/\\(\\?<[=!]/]', message: lookbehind },
        { selector: '[callee.name="RegExp"] > :matches(Literal[value=/\\(\\?<[=!]/], TemplateLiteral:has(TemplateElement[value.raw=/\\(\\?<[=!]/]))', message: lookbehind },
      ],
    },
  },
  {
    files: ['src/ui/primitives.tsx', 'src/ui/TaxonName.tsx', 'src/ui/PhotoPager.tsx'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/core/**'],
    rules: {
      'no-restricted-imports': [
        'error',
        { patterns: [{ regex: '^(?!\\./)|\\.\\.', message: 'src/core holds rules without I/O and imports nothing from outside.' }] },
      ],
    },
  },
  {
    files: ['src/{app,core,db,starter,sync,text,ui}/**'],
    rules: {
      'no-restricted-globals': ['error', { name: 'fetch', message: spaced }],
      'no-restricted-properties': ['error', ...['window', 'globalThis', 'global'].map((object) => ({ object, property: 'fetch', message: spaced }))],
    },
  },
]);
