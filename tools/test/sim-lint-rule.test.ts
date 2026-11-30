import { fileURLToPath } from 'node:url';
import { ESLint } from 'eslint';
import { beforeAll, describe, expect, it } from 'vitest';

// Guards CLAUDE.md hard rule 1: the root ESLint config must reject
// non-deterministic APIs inside packages/sim, and only there.
const repoRoot = fileURLToPath(new URL('../..', import.meta.url));
const eslint = new ESLint({ cwd: repoRoot });

async function bannedRuleHits(code: string, filePath: string): Promise<string[]> {
  const [result] = await eslint.lintText(code, { filePath });
  return (result?.messages ?? [])
    .map((m) => m.ruleId ?? 'parse-error')
    .filter((id) => id.startsWith('no-restricted') || id === 'parse-error');
}

const SIM_FILE = 'packages/sim/src/example.ts';

describe('sim determinism lint rule', () => {
  // ESLint's first lint loads the whole typescript-eslint config, which can take longer than the
  // default 5 s test timeout on a busy machine; pay that once up front.
  beforeAll(async () => {
    await eslint.lintText('', { filePath: SIM_FILE });
  }, 60_000);

  const banned = [
    'export const a = Math.random();',
    'export const a = Math.sin(1);',
    'export const a = Math.cos(1);',
    'export const a = Math.sqrt(4);',
    'export const a = Math.atan2(1, 1);',
    'export const a = Math.pow(2, 3);',
    'export const { random } = Math;',
    'export const a = Date.now();',
    'export const a = new Date();',
    'export const a = performance.now();',
  ];

  it.each(banned)('rejects `%s` in packages/sim', async (code) => {
    expect(await bannedRuleHits(code, SIM_FILE)).toHaveLength(1);
  });

  it('allows integer helpers in packages/sim', async () => {
    const code = 'export const a = Math.trunc(Math.imul(3, 4) / 2) + Math.abs(-1);';
    expect(await bannedRuleHits(code, SIM_FILE)).toEqual([]);
  });

  it('does not apply outside packages/sim', async () => {
    const code = 'export const a = Math.random() + Date.now() + performance.now();';
    expect(await bannedRuleHits(code, 'apps/client/src/example.ts')).toEqual([]);
  });
});
