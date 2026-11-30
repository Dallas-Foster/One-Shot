import type { Building } from '@one-job/sim';
import json from '../../../content/buildings/building-001.json';
import rookieJson from '../../../content/buildings/rookie.json';

/** A fresh deep copy of building 1, safe to mutate. */
export function building1(): Building {
  return JSON.parse(JSON.stringify(json)) as Building;
}

/** A fresh deep copy of the rookie job building. */
export function rookieBuilding(): Building {
  return JSON.parse(JSON.stringify(rookieJson)) as Building;
}
