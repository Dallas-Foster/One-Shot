// Premium masks (chrome skull, tiger, astronaut, disco, ghost) and the rare ones with animated
// glow or shimmer in the client (gold bar, neon oni, mirror). `glow` builders take a second mesh
// for the parts that use the emissive material.
import { makeRand } from '../lib/rng';
import { rotX, rotZ, translate } from '../lib/mat';
import { MeshBuilder, hex, mix, shade, type Rgb } from '../lib/mesh';
import { banded, decal, onShell, shell, shellRings, spot } from './mask-parts';

const INK = hex(0x101318);

export function chromeSkull(mb: MeshBuilder): void {
  const rings = shellRings(0.009);
  const chrome = hex(0xc9d1da);
  shell(mb, rings, 14, (ring, a, side) =>
    shade(chrome, 0.82 + ((side + ring) % 3) * 0.09 - Math.abs(a) / 1200),
  );
  const at = onShell(rings, 0.005);
  for (const s of [1, -1]) spot(mb, s * 22, 0.098, 0.024, 0.02, at(s * 22, 0.098), INK);
  spot(mb, 0, 0.062, 0.01, 0.014, at(0, 0.062), INK); // nose
  // Teeth.
  for (let i = -3; i <= 2; i++) {
    const a = (i + 0.5) * 9;
    decal(mb, a, 0.025, 0.012, 0.024, at(a, 0.025), i % 2 === 0 ? hex(0xe8ecef) : hex(0xb9c0c8));
  }
  decal(mb, 0, 0.012, 0.07, 0.003, at(0, 0.012) + 0.001, INK);
}

export function tiger(mb: MeshBuilder): void {
  const rings = shellRings(0.009);
  const fur = hex(0xe0882c);
  const stripe = hex(0x1c1410);
  shell(mb, rings, 14, (ring, a, side) => {
    if (Math.abs(a) < 30 && ring >= 1 && ring <= 2) return hex(0xf3ede2); // muzzle
    if ((side + ring * 2) % 5 === 0 && Math.abs(a) > 25) return stripe;
    return banded(fur, ring, 0.06);
  });
  const at = onShell(rings, 0.005);
  for (const s of [1, -1]) {
    spot(mb, s * 22, 0.1, 0.018, 0.01, at(s * 22, 0.1), hex(0xe9d34a));
    spot(mb, s * 22, 0.1, 0.005, 0.009, at(s * 22, 0.1) + 0.001, INK);
    // Ears: little pyramids with pink fronts.
    mb.with(translate(s * 0.06, 0.16, -0.01), () =>
      mb.with(rotZ(-s * 20), () =>
        mb.loft(
          [
            { y: 0, rx: 0.028, rz: 0.014 },
            { y: 0.045, rx: 0 },
          ],
          4,
          (_r, side) => (side === 2 ? hex(0xd98a8a) : fur),
        ),
      ),
    );
    decal(mb, s * 14, 0.15, 0.01, 0.03, at(s * 14, 0.15), stripe); // brow stripes
  }
  mb.with(translate(0, 0.055, at(0, 0.055) - 0.004), () =>
    mb.loft(
      [
        { y: -0.01, rx: 0.016, rz: 0.01 },
        { y: 0.008, rx: 0.02, rz: 0.012 },
      ],
      6,
      hex(0x2a1e1e),
    ),
  );
}

export function astronaut(mb: MeshBuilder): void {
  const white = hex(0xeef0f2);
  const visor = hex(0xd8a23a);
  mb.with(translate(0, 0.085, 0.004), () =>
    mb.sphere(0.112, 0.118, 0.116, 14, 9, (ring, side) => {
      const a = -180 + ((side + 0.5) * 360) / 14;
      if (ring >= 3 && ring <= 5 && Math.abs(a) < 60)
        return mix(visor, hex(0xfff0c0), ring === 5 ? 0.4 : 0);
      return shade(white, 0.92 + (ring % 2) * 0.06);
    }),
  );
  mb.loft(
    [
      { y: -0.05, rx: 0.075, rz: 0.08 },
      { y: -0.02, rx: 0.085, rz: 0.09 },
    ],
    12,
    hex(0x9aa3ad),
  ); // neck ring
  for (const s of [1, -1]) {
    mb.box([s * 0.1 - 0.015, 0.11, -0.02], [s * 0.1 + 0.015, 0.14, 0.02], hex(0xd0d4d8));
    mb.box([s * 0.1 - 0.012, 0.115, 0.02], [s * 0.1 + 0.012, 0.135, 0.024], hex(0x9fe8ff)); // lamps
  }
}

export function disco(mb: MeshBuilder): void {
  const r = makeRand(77);
  const base = hex(0xd8dde4);
  const tiles: Rgb[] = [base, hex(0xaab1bb), hex(0xf4f6f8), hex(0x8a929d)];
  const accents: Rgb[] = [hex(0xff5fa8), hex(0x4fe3ff), hex(0xffd84a)];
  const pick = new Map<string, Rgb>();
  mb.with(translate(0, 0.085, 0.004), () =>
    mb.sphere(0.107, 0.11, 0.11, 16, 10, (ring, side) => {
      const k = `${ring}:${side}`;
      let c = pick.get(k);
      if (c === undefined) {
        const v = r();
        c =
          v < 0.08
            ? (accents[Math.floor(r() * accents.length)] ?? base)
            : (tiles[Math.floor(v * tiles.length)] ?? base);
        pick.set(k, c);
      }
      return c;
    }),
  );
}

export function ghost(mb: MeshBuilder): void {
  const sheet = hex(0xe9edf1);
  mb.loft(
    [
      { y: -0.15, rx: 0.135, rz: 0.13 },
      { y: -0.09, rx: 0.115, rz: 0.11 },
      { y: -0.02, rx: 0.098, rz: 0.1 },
      { y: 0.05, rx: 0.094, rz: 0.1, cz: 0.004 },
      { y: 0.12, rx: 0.092, rz: 0.098 },
      { y: 0.17, rx: 0.075, rz: 0.08 },
      { y: 0.2, rx: 0.04, rz: 0.045 },
      { y: 0.208, rx: 0 },
    ],
    16,
    (ring, side) => shade(sheet, 0.86 + ring * 0.02 - (side % 2) * 0.04),
    { caps: false },
  );
  for (const s of [1, -1]) spot(mb, s * 20, 0.1, 0.016, 0.026, 0.107, INK);
  spot(mb, 0, 0.03, 0.014, 0.02, 0.108, INK);
}

export function goldBar(mb: MeshBuilder, glow: MeshBuilder): void {
  const gold = hex(0xe9b53c);
  const edge = hex(0xb9862a);
  const rings = [
    { y: -0.05, rx: 0.135, rz: 0.13 },
    { y: -0.03, rx: 0.14, rz: 0.135 },
    { y: 0.0, rx: 0.136, rz: 0.131 },
    { y: 0.04, rx: 0.13, rz: 0.125 },
    { y: 0.08, rx: 0.124, rz: 0.119 },
    { y: 0.12, rx: 0.118, rz: 0.113 },
    { y: 0.16, rx: 0.112, rz: 0.107 },
    { y: 0.2, rx: 0.106, rz: 0.1 },
    { y: 0.215, rx: 0.095, rz: 0.09 },
  ];
  glow.loft(
    rings,
    8,
    (ring, side) => (side % 2 === 1 ? edge : ring === 1 ? shade(gold, 1.08) : gold),
    { startDeg: -180 + 22.5 },
  );
  const z = 0.122;
  decal(mb, 0, 0.1, 0.11, 0.016, z, INK); // eye slit
  // Stamped bars on the front face.
  for (let i = 0; i < 4; i++)
    glow.box(
      [-0.045 + i * 0.024, 0.15, z - 0.004],
      [-0.03 + i * 0.024, 0.18, z + 0.004],
      shade(gold, 0.85),
    );
  glow.box([-0.05, 0.03, z - 0.004], [0.05, 0.05, z + 0.004], shade(gold, 0.85));
}

export function neonOni(mb: MeshBuilder, glow: MeshBuilder): void {
  const rings = shellRings(0.01);
  const red = hex(0x8c1b22);
  shell(mb, rings, 14, (ring, a) =>
    Math.abs(a) > 120 ? shade(red, 0.6) : banded(red, ring, 0.08),
  );
  const at = onShell(rings, 0.004);
  for (const s of [1, -1]) {
    spot(mb, s * 22, 0.1, 0.02, 0.009, at(s * 22, 0.1), hex(0xffe14a));
    // Horns curving up and out.
    mb.with(translate(s * 0.055, 0.155, 0.02), () =>
      mb.with(rotZ(-s * 25), () =>
        mb.loft(
          [
            { y: 0, rx: 0.018 },
            { y: 0.03, rx: 0.014, cx: s * 0.006 },
            { y: 0.055, rx: 0.008, cx: s * 0.016 },
            { y: 0.07, rx: 0, cx: s * 0.028 },
          ],
          6,
          (ring) => mix(hex(0xe6dccb), hex(0x3a3330), ring / 3),
        ),
      ),
    );
    // Fangs.
    mb.with(translate(s * 0.022, 0.03, at(s * 15, 0.03) - 0.002), () =>
      mb.with(rotX(180), () =>
        mb.loft(
          [
            { y: 0, rx: 0.007 },
            { y: 0.022, rx: 0 },
          ],
          4,
          hex(0xf2efe6),
        ),
      ),
    );
    // Neon lines: brow and cheeks.
    glow.box(
      [s * 0.012, 0.128, at(s * 20, 0.128) - 0.004],
      [s * 0.06, 0.134, at(s * 20, 0.128) + 0.002],
      hex(0x3ff0ff),
    );
    glow.box(
      [s * 0.05, 0.05, at(s * 34, 0.06) - 0.012],
      [s * 0.056, 0.085, at(s * 34, 0.06) - 0.004],
      hex(0x3ff0ff),
    );
  }
  glow.box([-0.004, 0.14, at(0, 0.14) - 0.004], [0.004, 0.17, at(0, 0.14) + 0.002], hex(0x3ff0ff));
}

export function mirror(mb: MeshBuilder, glow: MeshBuilder): void {
  const rings = shellRings(0.014).slice(0, 8);
  const silver = hex(0xdfe6ee);
  shell(
    glow,
    rings,
    14,
    (ring, a) => mix(silver, hex(0x9fb4c8), Math.abs(a) / 140 + (ring % 2) * 0.05),
    { arc: 220, caps: false },
  );
  // Dark rim and strap.
  mb.loft(
    [
      { y: -0.03, rx: 0.08, rz: 0.086, cz: 0.004 },
      { y: -0.018, rx: 0.08, rz: 0.086, cz: 0.004 },
    ],
    14,
    hex(0x2a2f36),
    { caps: false, arc: 220, startDeg: -110 },
  );
  mb.loft(
    [
      { y: 0.09, rx: 0.09, rz: 0.096 },
      { y: 0.105, rx: 0.09, rz: 0.096 },
    ],
    14,
    hex(0x1d2026),
    { caps: false, arc: 150, startDeg: 105 },
  );
}
