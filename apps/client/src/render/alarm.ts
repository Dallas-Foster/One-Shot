// Alarm wash (docs/spec-client.md, Effects): once the vault opens, the scene lights lerp to alarm red
// and strobe at 1 Hz.
import * as THREE from 'three';

export const ALARM_RAMP_SECONDS = 1.5;
export const STROBE_HZ = 1;
export const ALARM_RED = 0xff2a22;
/** Light level in the dark half of each strobe cycle. */
export const STROBE_LOW = 0.45;

/** 0 → 1 over the ramp after the vault opens (smoothstep). */
export function alarmMix(secondsSinceOpen: number): number {
  const t = Math.min(1, Math.max(0, secondsSinceOpen / ALARM_RAMP_SECONDS));
  return t * t * (3 - 2 * t);
}

/** Strobe multiplier: bright for the first half of every second, dim for the second half. */
export function strobe(secondsSinceOpen: number): number {
  if (secondsSinceOpen < 0) return 1;
  const phase = (secondsSinceOpen * STROBE_HZ) % 1;
  return phase < 0.5 ? 1 : STROBE_LOW;
}

export type SceneLights = { ambient: THREE.AmbientLight; sun: THREE.DirectionalLight };

type Base = { color: THREE.Color; intensity: number };

export class AlarmWash {
  private readonly base: { ambient: Base; sun: Base };
  private readonly red = new THREE.Color(ALARM_RED);
  private since = -1; // seconds since the vault opened; −1 = closed

  constructor(private readonly lights: SceneLights) {
    this.base = {
      ambient: { color: lights.ambient.color.clone(), intensity: lights.ambient.intensity },
      sun: { color: lights.sun.color.clone(), intensity: lights.sun.intensity },
    };
  }

  /** Seconds since the vault opened, or −1 while it is closed. */
  get seconds(): number {
    return this.since;
  }

  update(vaultOpen: boolean, dtMs: number): void {
    if (!vaultOpen) this.since = -1;
    else this.since = this.since < 0 ? 0 : this.since + dtMs / 1000;
    const mix = this.since < 0 ? 0 : alarmMix(this.since);
    const s = mix === 0 ? 1 : 1 - mix + mix * strobe(this.since);
    for (const key of ['ambient', 'sun'] as const) {
      const light = this.lights[key];
      const b = this.base[key];
      light.color.copy(b.color).lerp(this.red, mix * (key === 'ambient' ? 0.85 : 0.6));
      light.intensity = b.intensity * s;
    }
  }

  reset(): void {
    this.update(false, 0);
  }
}
