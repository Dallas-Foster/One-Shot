// Optional low-res bloom (docs/spec-client.md, PS2 pass): three's UnrealBloomPass run straight on
// the 854×480 world target, before the PS2 pass. It runs at half the target size and its mip
// chain starts at half of that (213×120), so the glow is soft and cheap (~1 ms on Intel HD 520).
// Only bright things bloom: lamps, screens, the alarm strobe, cones.
import * as THREE from 'three';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { RENDER_H, RENDER_W } from './view-math';

export const BLOOM = { strength: 0.55, radius: 0.35, threshold: 0.82 } as const;

export type Bloom = {
  /** Add the glow onto target (which keeps its depth for the fog). */
  apply(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): void;
  dispose(): void;
};

export function createBloom(): Bloom {
  const pass = new UnrealBloomPass(
    new THREE.Vector2(RENDER_W / 2, RENDER_H / 2),
    BLOOM.strength,
    BLOOM.radius,
    BLOOM.threshold,
  );
  return {
    apply(renderer, target) {
      // writeBuffer is unused when the pass blends back into its read buffer.
      pass.render(renderer, target, target, 0, false);
    },
    dispose() {
      pass.dispose();
    },
  };
}
