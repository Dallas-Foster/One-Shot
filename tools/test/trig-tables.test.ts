import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { COS, SIN } from '../../packages/sim/src/fixed';
import { generatedBlock, table } from '../gen-trig-tables';

// The sim can't call Math.cos/sin, so this check lives in tools: the committed integer
// tables must equal round(f(d°) × 1000) and must not have been edited by hand.
describe('committed trig tables in packages/sim/src/fixed.ts', () => {
  it('equal round(cos/sin × 1000) for 0–359°', () => {
    expect(COS).toEqual(table(Math.cos));
    expect(SIN).toEqual(table(Math.sin));
  });

  it('match the generator output byte for byte', () => {
    const path = fileURLToPath(new URL('../../packages/sim/src/fixed.ts', import.meta.url));
    const source = readFileSync(path, 'utf8').replace(/\r\n/g, '\n');
    expect(source).toContain(generatedBlock());
  });
});
