// Shared setup for the week, schedule and rotation tests.
import { BuildingJson, DAY_MS } from '@one-job/shared';
import building001 from '../../../../content/buildings/building-001.json';
import type { MailMessage } from '../auth/mailer';
import { createRotation, type JobLog } from '../jobs/rotate';
import type { Validator } from '../jobs/validate';
import type { TestHarness } from './helpers';

/** Monday 30 November 2026 00:00 UTC: the week TEST_START_MS falls in. */
export const MON = Date.UTC(2026, 10, 30);
export const at = (day: number, h = 0, m = 0, s = 0, ms = 0) =>
  MON + day * DAY_MS + (((h * 60 + m) * 60 + s) * 1000 + ms);

export const BUILDING_001 = BuildingJson.parse(building001);

/** building-001 under another id, standing in for more content. */
export function copyOf001(id: string, version = 1): BuildingJson {
  return { ...structuredClone(BUILDING_001), id, version, name: `Copy ${id}` };
}

export interface LogLine {
  level: 'info' | 'warn' | 'error';
  msg: string | undefined;
  obj: object;
}

export function testRotation(
  t: TestHarness,
  alertEmail?: string,
  validator?: Pick<Validator, 'drain'>,
) {
  const logs: LogLine[] = [];
  const mail: MailMessage[] = [];
  const line =
    (level: LogLine['level']) =>
    (obj: object, msg?: string): void => {
      logs.push({ level, msg, obj });
    };
  const log: JobLog = { info: line('info'), warn: line('warn'), error: line('error') };
  const rotation = createRotation({
    db: t.db,
    now: () => t.clock.now,
    mailer: { send: (m) => (mail.push(m), Promise.resolve()) },
    alertEmail,
    log,
    ...(validator === undefined ? {} : { validator }),
  });
  return { rotation, logs, mail };
}
