// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

// packages/sim must be deterministic (CLAUDE.md hard rule 1, docs/spec-sim.md).
const SIM_MESSAGE = 'packages/sim is deterministic: use fixed.ts / rng.ts instead.';
const bannedMath = ['random', 'sin', 'cos', 'sqrt', 'atan2', 'pow'].map((property) => ({
  object: 'Math',
  property,
  message: SIM_MESSAGE,
}));

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/dist-*/**',
      '**/build/**',
      '**/coverage/**',
      '**/.vite/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['packages/sim/**/*.{ts,tsx,js,mjs,cjs}'],
    rules: {
      'no-restricted-properties': ['error', ...bannedMath],
      'no-restricted-globals': [
        'error',
        { name: 'Date', message: SIM_MESSAGE },
        { name: 'performance', message: SIM_MESSAGE },
      ],
    },
  },
);
