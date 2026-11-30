// Shared body plan for the three characters: low-poly lofts rigidly skinned to the rig, plus the
// belt and cap accessories. Outfits pick the colours.
import { MeshBuilder, hex, shade, type Rgb, type Ring } from '../lib/mesh';
import { boneAt, boneIndex } from './rig';

export type Outfit = {
  skin: Rgb;
  top: Rgb;
  topTrim: Rgb;
  legs: Rgb;
  shoes: Rgb;
  hands: Rgb;
  hair: Rgb;
};

type Side = 1 | -1; // +1 = left (+x), −1 = right

/** Vertical tapered tube on joint `bone`, from y0 (radius r0) up to y1 (radius r1). */
function limb(
  mb: MeshBuilder,
  bone: string,
  x: number,
  y0: number,
  y1: number,
  r0: number,
  r1: number,
  color: Rgb,
  z = 0,
): void {
  mb.joint = boneIndex(bone);
  const mid = (y0 + y1) / 2;
  const rm = (r0 + r1) / 2 + 0.004;
  const rings: Ring[] = [
    { y: y0, rx: r0 * 0.85, cx: x, cz: z },
    { y: y0 + (y1 - y0) * 0.12, rx: r0, cx: x, cz: z },
    { y: mid, rx: rm, cx: x, cz: z },
    { y: y1 - (y1 - y0) * 0.12, rx: r1, cx: x, cz: z },
    { y: y1, rx: r1 * 0.85, cx: x, cz: z },
  ];
  mb.loft(rings, 8, (ring) => (ring === 2 ? shade(color, 0.92) : color));
}

function head(mb: MeshBuilder, o: Outfit, hair: boolean): void {
  mb.joint = boneIndex('head');
  const y = boneAt('head')[1];
  const skinFace = (ring: number, side: number): Rgb => {
    if (hair && ring >= 3) return o.hair;
    if (hair && ring === 2 && (side < 3 || side > 7)) return o.hair; // back of the head
    return side === 0 && ring === 1 ? shade(o.skin, 0.85) : o.skin;
  };
  mb.loft(
    [
      { y: y - 0.01, rx: 0.045, rz: 0.05 },
      { y: y + 0.03, rx: 0.068, rz: 0.075, cz: 0.006 },
      { y: y + 0.08, rx: 0.076, rz: 0.082, cz: 0.004 },
      { y: y + 0.125, rx: 0.074, rz: 0.08 },
      { y: y + 0.158, rx: 0.055, rz: 0.06, cz: -0.004 },
      { y: y + 0.17, rx: 0.025, rz: 0.03, cz: -0.004 },
    ],
    10,
    skinFace,
  );
  // Nose, ears and eyes.
  mb.cube([0, y + 0.07, 0.085], [0.022, 0.03, 0.02], shade(o.skin, 0.9));
  for (const s of [1, -1] as Side[]) {
    mb.cube([s * 0.078, y + 0.075, -0.004], [0.014, 0.034, 0.024], shade(o.skin, 0.88));
    mb.cube([s * 0.03, y + 0.095, 0.078], [0.022, 0.012, 0.008], hex(0x1a1a22));
  }
}

function torso(mb: MeshBuilder, o: Outfit): void {
  mb.joint = boneIndex('hips');
  mb.loft(
    [
      { y: 0.42, rx: 0.088, rz: 0.058 },
      { y: 0.47, rx: 0.098, rz: 0.064 },
      { y: 0.53, rx: 0.094, rz: 0.06 },
    ],
    10,
    (ring) => (ring === 1 ? shade(o.legs, 0.8) : o.legs),
  );
  mb.joint = boneIndex('spine');
  mb.loft(
    [
      { y: 0.52, rx: 0.092, rz: 0.06 },
      { y: 0.58, rx: 0.095, rz: 0.062 },
      { y: 0.645, rx: 0.1, rz: 0.064 },
    ],
    10,
    (ring) => (ring === 0 ? o.topTrim : o.top),
  );
  mb.joint = boneIndex('chest');
  mb.loft(
    [
      { y: 0.635, rx: 0.102, rz: 0.066 },
      { y: 0.7, rx: 0.115, rz: 0.07, cz: 0.004 },
      { y: 0.76, rx: 0.122, rz: 0.066 },
      { y: 0.795, rx: 0.1, rz: 0.055 },
      { y: 0.81, rx: 0.045, rz: 0.04 },
    ],
    10,
    (ring, side) => (ring === 3 && side % 5 === 0 ? o.topTrim : o.top),
  );
  // Shoulder caps.
  for (const s of [1, -1] as Side[])
    mb.cube([s * 0.118, 0.775, 0], [0.06, 0.05, 0.08], shade(o.top, 0.95));
  mb.joint = boneIndex('neck');
  mb.loft(
    [
      { y: 0.78, rx: 0.034, rz: 0.034 },
      { y: 0.85, rx: 0.03, rz: 0.032 },
    ],
    8,
    o.skin,
  );
}

function arms(mb: MeshBuilder, o: Outfit, sleeve: Rgb): void {
  for (const s of [1, -1] as Side[]) {
    const tag = s === 1 ? 'L' : 'R';
    limb(mb, `upperArm_${tag}`, s * 0.13, 0.615, 0.79, 0.03, 0.038, sleeve);
    limb(mb, `foreArm_${tag}`, s * 0.137, 0.49, 0.63, 0.026, 0.031, sleeve);
    mb.joint = boneIndex(`hand_${tag}`);
    mb.loft(
      [
        { y: 0.425, rx: 0.016, rz: 0.022, cx: s * 0.141 },
        { y: 0.45, rx: 0.024, rz: 0.03, cx: s * 0.141 },
        { y: 0.495, rx: 0.026, rz: 0.028, cx: s * 0.14 },
      ],
      6,
      o.hands,
    );
    mb.cube([s * 0.135, 0.46, 0.022], [0.014, 0.03, 0.016], shade(o.hands, 0.85)); // thumb
  }
}

function legs(mb: MeshBuilder, o: Outfit): void {
  for (const s of [1, -1] as Side[]) {
    const tag = s === 1 ? 'L' : 'R';
    limb(mb, `thigh_${tag}`, s * 0.062, 0.25, 0.49, 0.042, 0.054, o.legs);
    limb(mb, `shin_${tag}`, s * 0.065, 0.055, 0.275, 0.034, 0.042, o.legs);
    mb.joint = boneIndex(`foot_${tag}`);
    const x = s * 0.066;
    mb.box([x - 0.036, 0, -0.045], [x + 0.036, 0.02, 0.1], shade(o.shoes, 0.6)); // sole
    mb.box([x - 0.034, 0.02, -0.042], [x + 0.034, 0.07, 0.04], o.shoes);
    mb.box([x - 0.032, 0.02, 0.04], [x + 0.032, 0.05, 0.095], o.shoes, {
      pz: shade(o.shoes, 0.85),
    });
  }
}

export type Extras = (mb: MeshBuilder) => void;

export function buildBody(
  o: Outfit,
  opts: { hair: boolean; sleeve?: Rgb; extras: Extras },
): MeshBuilder {
  const mb = new MeshBuilder();
  head(mb, o, opts.hair);
  torso(mb, o);
  arms(mb, o, opts.sleeve ?? o.top);
  legs(mb, o);
  opts.extras(mb);
  return mb;
}

/** Belt with buckle on the hips. */
export function belt(mb: MeshBuilder, color: Rgb, buckle: Rgb): void {
  mb.joint = boneIndex('hips');
  mb.loft(
    [
      { y: 0.505, rx: 0.1, rz: 0.066 },
      { y: 0.53, rx: 0.1, rz: 0.066 },
    ],
    10,
    color,
    { caps: false },
  );
  mb.cube([0, 0.517, 0.068], [0.03, 0.022, 0.008], buckle);
}

/** Cap on the head: crown loft plus a brim towards +z. */
export function cap(
  mb: MeshBuilder,
  crown: Rgb,
  brim: Rgb,
  band: Rgb | null,
  peaked: boolean,
): void {
  mb.joint = boneIndex('head');
  const y = boneAt('head')[1];
  mb.loft(
    [
      { y: y + 0.11, rx: 0.081, rz: 0.087 },
      { y: y + 0.135, rx: 0.083, rz: 0.089 },
      {
        y: y + (peaked ? 0.175 : 0.16),
        rx: peaked ? 0.09 : 0.07,
        rz: peaked ? 0.096 : 0.075,
        cz: peaked ? 0.006 : 0,
      },
      { y: y + (peaked ? 0.19 : 0.175), rx: peaked ? 0.06 : 0.04, rz: peaked ? 0.065 : 0.045 },
    ],
    10,
    (ring) => (ring === 0 && band !== null ? band : crown),
  );
  mb.loft(
    [
      { y: y + 0.11, rx: 0.07, rz: 0.06, cz: 0.08 },
      { y: y + 0.118, rx: 0.07, rz: 0.06, cz: 0.085 },
    ],
    8,
    brim,
    { arc: 180, startDeg: -90 },
  );
  mb.box([-0.07, y + 0.108, 0.07], [0.07, y + 0.116, 0.14], brim);
}
