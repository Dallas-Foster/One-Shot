import type { Building } from '@one-job/sim';
import json from '../../../content/buildings/building-001.json';

/** A fresh deep copy of building 1, safe to mutate. */
export function building1(): Building {
  return JSON.parse(JSON.stringify(json)) as Building;
}
