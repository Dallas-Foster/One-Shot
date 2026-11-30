// The three Founder Pack masks (docs/spec-money.md: 3 exclusive masks, sold only in the first
// 8 weeks): Blueprint (drafting-paper blue with a white grid), Safecracker (leather hood with brass
// goggles) and Vault Dial (brushed steel with a combination dial on the brow). Original designs.
import { rotX, translate } from '../lib/mat';
import { MeshBuilder, hex, mix, shade } from '../lib/mesh';
import { banded, decal, onShell, shell, shellRings, spot } from './mask-parts';

const INK = hex(0x0f1216);

export function blueprint(mb: MeshBuilder): void {
  const rings = shellRings(0.008);
  const paper = hex(0x1f4f8f);
  const line = hex(0xd9e8f7);
  shell(mb, rings, 16, (ring, a, side) => {
    if (ring === 4 && Math.abs(a) < 40) return INK; // eye band
    if (side % 4 === 0 || ring % 3 === 0) return mix(paper, line, 0.55); // grid lines
    return banded(paper, ring, 0.05);
  });
  const at = onShell(rings, 0.004);
  // A drafted outline round each eye and a dimension line across the brow.
  for (const s of [1, -1]) {
    spot(mb, s * 22, 0.098, 0.026, 0.017, at(s * 22, 0.098), line);
    spot(mb, s * 22, 0.098, 0.019, 0.011, at(s * 22, 0.098) + 0.001, INK);
    decal(mb, s * 34, 0.14, 0.004, 0.018, at(s * 34, 0.14), line); // end ticks
  }
  decal(mb, 0, 0.14, 0.11, 0.003, at(0, 0.14), line);
  decal(mb, 0, 0.035, 0.05, 0.004, at(0, 0.035), line); // mouth line
}

export function safecracker(mb: MeshBuilder): void {
  const rings = shellRings(0.008);
  const leather = hex(0x3a2a22);
  const brass = hex(0xc8963c);
  shell(mb, rings, 16, (ring, a) => {
    if (ring === 2 && Math.abs(a) < 14) return shade(leather, 0.6); // mouth slit
    return banded(leather, ring, 0.1);
  });
  const at = onShell(rings, 0.002);
  for (const s of [1, -1]) {
    const z = at(s * 22, 0.1);
    // Goggle cups: short brass tubes facing forward with dark green lenses.
    mb.with(translate(s * 0.036, 0.1, z - 0.012), () =>
      mb.with(rotX(90), () =>
        mb.loft(
          [
            { y: 0, rx: 0.022, rz: 0.022 },
            { y: 0.022, rx: 0.021, rz: 0.021 },
          ],
          8,
          (r) => (r === 0 ? shade(brass, 0.8) : brass),
        ),
      ),
    );
    spot(mb, s * 22, 0.1, 0.017, 0.017, z + 0.011, hex(0x24443a));
    decal(mb, s * 52, 0.1, 0.05, 0.012, at(s * 52, 0.1), hex(0x1c1410)); // strap
  }
  decal(mb, 0, 0.1, 0.014, 0.008, at(0, 0.1) + 0.006, shade(brass, 0.85)); // bridge
}

export function vaultDial(mb: MeshBuilder, glow: MeshBuilder): void {
  const rings = shellRings(0.009);
  const steel = hex(0x8d98a3);
  shell(mb, rings, 16, (ring, a, side) => {
    if (ring === 4 && Math.abs(a) < 38) return INK; // visor slot
    return shade(steel, 0.86 + ((side + ring) % 2) * 0.08 - Math.abs(a) / 1600);
  });
  const at = onShell(rings, 0.003);
  // Rivets round the face.
  for (let i = -4; i <= 4; i++) {
    spot(mb, i * 15, 0.02, 0.005, 0.005, at(i * 15, 0.02), shade(steel, 0.6));
  }
  // The dial: a disc on the brow with ticks, and a gold ring that glows.
  const z = at(0, 0.145);
  mb.with(translate(0, 0.145, z - 0.004), () =>
    mb.with(rotX(90), () =>
      mb.loft(
        [
          { y: 0, rx: 0.03, rz: 0.03 },
          { y: 0.008, rx: 0.028, rz: 0.028 },
        ],
        12,
        hex(0x2b3036),
      ),
    ),
  );
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const x = Math.sin(a) * 0.021;
    const y = 0.145 + Math.cos(a) * 0.021;
    mb.quad(
      [x - 0.002, y - 0.002, z + 0.0045],
      [x + 0.002, y - 0.002, z + 0.0045],
      [x + 0.002, y + 0.002, z + 0.0045],
      [x - 0.002, y + 0.002, z + 0.0045],
      hex(0xe6e9ec),
    );
  }
  glow.with(translate(0, 0.145, z - 0.006), () =>
    glow.with(rotX(90), () =>
      glow.loft(
        [
          { y: 0, rx: 0.036, rz: 0.036 },
          { y: 0.006, rx: 0.033, rz: 0.033 },
        ],
        12,
        hex(0xe0b040),
        { caps: false },
      ),
    ),
  );
}
