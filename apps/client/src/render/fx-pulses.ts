// Expanding flat rings on the floor: noise rings (radius from the sim's noise event, coloured by
// loudness) and the EMP's blue pulse. Pooled; each ring grows and fades over its lifetime.
import * as THREE from 'three';
import { NOISE_DRILL_RADIUS_UNITS, NOISE_RUN_RADIUS_UNITS, SUB } from '@one-job/sim';
import { SLAB_H, floorY } from './level';

export const MAX_PULSES = 32;
export const NOISE_RING_SECONDS = 0.7;
export const EMP_PULSE_SECONDS = 0.8;
export const EMP_COLOR = 0x4fc3ff;

/** Noise ring colour: quiet steps white, running and doors orange, drill-loud red. */
export function noiseColor(radiusUnits: number): number {
  if (radiusUnits >= NOISE_DRILL_RADIUS_UNITS) return 0xff3a2a;
  if (radiusUnits >= NOISE_RUN_RADIUS_UNITS) return 0xffa040;
  return 0xf0f0e8;
}

const ringGeometry = new THREE.RingGeometry(0.92, 1, 40).rotateX(-Math.PI / 2);

type Pulse = {
  mesh: THREE.Mesh;
  material: THREE.MeshBasicMaterial;
  age: number;
  life: number;
  radius: number;
  floor: number;
  peak: number;
};

export class PulsePool {
  readonly object = new THREE.Group();
  private pulses: Pulse[] = [];

  /** Start a ring at tile-space centre (x, y) on a floor, growing to radius tiles. */
  spawn(
    floor: number,
    x: number,
    y: number,
    radius: number,
    color: number,
    life: number,
    peak = 0.7,
  ): void {
    let p = this.pulses.find((q) => q.age >= q.life);
    if (p === undefined) {
      if (this.pulses.length >= MAX_PULSES) return;
      const material = new THREE.MeshBasicMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      });
      const mesh = new THREE.Mesh(ringGeometry, material);
      mesh.renderOrder = 3;
      p = { mesh, material, age: 0, life, radius, floor, peak };
      this.pulses.push(p);
      this.object.add(mesh);
    }
    Object.assign(p, { age: 0, life, radius, floor, peak });
    p.material.color.setHex(color);
    p.mesh.position.set(x, floorY(floor) + SLAB_H + 0.03, y);
    p.mesh.visible = true;
    this.layout(p);
  }

  /** A noise event (units) as a ring. */
  noise(floor: number, x: number, y: number, radiusUnits: number): void {
    this.spawn(
      floor,
      x / SUB,
      y / SUB,
      radiusUnits / SUB,
      noiseColor(radiusUnits),
      NOISE_RING_SECONDS,
    );
  }

  update(dtMs: number, floor: number): void {
    for (const p of this.pulses) {
      p.age += dtMs / 1000;
      this.layout(p);
      p.mesh.visible = p.age < p.life && p.floor === floor;
    }
  }

  /** Rings still expanding (tests and the noise meter). */
  active(): number {
    return this.pulses.filter((p) => p.age < p.life).length;
  }

  private layout(p: Pulse): void {
    const t = Math.min(1, p.age / p.life);
    const r = Math.max(0.05, p.radius * (1 - (1 - t) * (1 - t)));
    p.mesh.scale.set(r, 1, r);
    p.material.opacity = p.peak * (1 - t);
  }

  dispose(): void {
    for (const p of this.pulses) p.material.dispose();
  }
}
