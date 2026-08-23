import eslint from '@eslint/js';
import globals from 'globals';

export default [
  {
    ignores: ['dist/**', 'node_modules/**', '*.vsix']
  },
  eslint.configs.recommended,
  {
    files: ['src/**/*.js', 'webpack.config.js'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
      sourceType: 'commonjs'
    },
    rules: {
      curly: ['error', 'all'],
      eqeqeq: ['error', 'always'],
      'no-throw-literal': 'error',
      'no-unused-vars': ['error', { argsIgnorePattern: '^_' }],
      semi: ['error', 'always']
    }
  },
  {
    files: ['media/**/*.js'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: {
        ...globals.browser,
        acquireVsCodeApi: 'readonly'
      },
      sourceType: 'script'
    }
  },
  {
    files: ['src/test/extension.integration.test.js'],
    languageOptions: {
      globals: {
        ...globals.node,
        suite: 'readonly',
        test: 'readonly'
      }
    }
  }
];
