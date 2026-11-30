import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { NOT_WEEKLY, parseFrom, readWeeklyBuildings } from '../seed-db';

describe('seed-db', () => {
  it('reads every weekly building in content/buildings and skips the rookie job', () => {
    const ids = readWeeklyBuildings().map((b) => (b as { id: string }).id);
    expect(ids).toContain('building-001');
    expect(ids).not.toContain('rookie');
    expect(NOT_WEEKLY.has('rookie')).toBe(true);
  });

  it('reads JSON files in name order and ignores other files', () => {
    const dir = mkdtempSync(join(tmpdir(), 'seed-db-'));
    writeFileSync(join(dir, 'b.json'), JSON.stringify({ id: 'b' }));
    writeFileSync(join(dir, 'a.json'), JSON.stringify({ id: 'a' }));
    writeFileSync(join(dir, 'rookie.json'), JSON.stringify({ id: 'rookie' }));
    writeFileSync(join(dir, 'notes.txt'), 'not a building');
    expect(readWeeklyBuildings(dir)).toEqual([{ id: 'a' }, { id: 'b' }]);
  });

  it('parses --from as a UTC date', () => {
    expect(parseFrom([])).toBeUndefined();
    expect(parseFrom(['--from', '2026-12-07'])).toBe(Date.UTC(2026, 11, 7));
    expect(() => parseFrom(['--from'])).toThrow(/YYYY-MM-DD/);
    expect(() => parseFrom(['--from', '7/12/2026'])).toThrow(/YYYY-MM-DD/);
  });
});
