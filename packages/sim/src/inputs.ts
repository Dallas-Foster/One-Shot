// Per-tick input packing and the replay encoding (docs/spec-sim.md, Time and inputs).
// Packed layout, least significant bit first (26 bits used, so a packed input is a
// non-negative int below 2^26):
//   bits 0–3   move direction 0–8 (0 = none, Dir codes)
//   bit  4     sneak
//   bit  5     run
//   bit  6     interact held
//   bits 7–9   gadget slot 0–4 (0 = none, Gadget codes)
//   bits 10–17 target tile x 0–255
//   bits 18–25 target tile y 0–255
// encodeInputs: run-length [value, count] pairs as unsigned LEB128 varints, then base64.
import { MAX_TICKS } from './constants';

export type Input = {
  dir: number; // 0–8
  sneak: boolean;
  run: boolean;
  interact: boolean;
  gadget: number; // 0–4
  targetX: number; // 0–255, only meaningful when a gadget fires
  targetY: number;
};

const DIR_SHIFT = 0;
const DIR_MASK = 0xf;
const SNEAK_BIT = 1 << 4;
const RUN_BIT = 1 << 5;
const INTERACT_BIT = 1 << 6;
const GADGET_SHIFT = 7;
const GADGET_MASK = 0x7;
const TX_SHIFT = 10;
const TY_SHIFT = 18;
const TARGET_MASK = 0xff;
const MAX_DIR = 8;
const MAX_GADGET = 4;
/** One past the largest packed value. */
export const INPUT_LIMIT = 1 << 26;

export const NO_INPUT = 0;

function checkField(name: string, v: number, max: number): void {
  if (!Number.isInteger(v) || v < 0 || v > max) {
    throw new RangeError(`Input.${name} must be an integer 0–${max}, got ${v}`);
  }
}

/** Pack an input into its 32-bit integer. Throws on out-of-range fields. */
export function packInput(i: Input): number {
  checkField('dir', i.dir, MAX_DIR);
  checkField('gadget', i.gadget, MAX_GADGET);
  checkField('targetX', i.targetX, TARGET_MASK);
  checkField('targetY', i.targetY, TARGET_MASK);
  return (
    (i.dir << DIR_SHIFT) |
    (i.sneak ? SNEAK_BIT : 0) |
    (i.run ? RUN_BIT : 0) |
    (i.interact ? INTERACT_BIT : 0) |
    (i.gadget << GADGET_SHIFT) |
    (i.targetX << TX_SHIFT) |
    (i.targetY << TY_SHIFT)
  );
}

/**
 * Unpack an input. Never throws: it reads the bit fields of n's low 32 bits, so a bad value gives
 * a deterministic (if odd) input. Out-of-range dir or gadget codes are treated as none by the sim.
 */
export function unpackInput(n: number): Input {
  const v = n >>> 0;
  return {
    dir: (v >>> DIR_SHIFT) & DIR_MASK,
    sneak: (v & SNEAK_BIT) !== 0,
    run: (v & RUN_BIT) !== 0,
    interact: (v & INTERACT_BIT) !== 0,
    gadget: (v >>> GADGET_SHIFT) & GADGET_MASK,
    targetX: (v >>> TX_SHIFT) & TARGET_MASK,
    targetY: (v >>> TY_SHIFT) & TARGET_MASK,
  };
}

/** True if n is exactly what packInput can produce. */
export function isValidInput(n: number): boolean {
  if (!Number.isInteger(n) || n < 0 || n >= INPUT_LIMIT) return false;
  return (
    ((n >>> DIR_SHIFT) & DIR_MASK) <= MAX_DIR && ((n >>> GADGET_SHIFT) & GADGET_MASK) <= MAX_GADGET
  );
}

// ── Encoding ─────────────────────────────────────────────────────────────────

/** Longest varint accepted: 5 bytes covers any uint32. */
const MAX_VARINT_BYTES = 5;

function writeVarint(out: number[], n: number): void {
  let v = n;
  while (v >= 0x80) {
    out.push((v % 0x80) | 0x80);
    v = Math.trunc(v / 0x80);
  }
  out.push(v);
}

/** Encode one input per tick as base64 of RLE [value, count] varint pairs. Throws on bad inputs. */
export function encodeInputs(inputs: readonly number[]): string {
  const bytes: number[] = [];
  let i = 0;
  while (i < inputs.length) {
    const value = inputs[i] ?? NO_INPUT;
    if (!isValidInput(value)) throw new RangeError(`inputs[${i}] is not a packed input: ${value}`);
    let count = 1;
    while (inputs[i + count] === value) count++;
    writeVarint(bytes, value);
    writeVarint(bytes, count);
    i += count;
  }
  return toBase64(bytes);
}

/**
 * Decode encodeInputs output. Strict, because ranked replays come from clients: throws on
 * malformed base64, truncated or over-long varints, zero counts, invalid inputs, or more than
 * MAX_TICKS inputs in total.
 */
export function decodeInputs(encoded: string): number[] {
  const bytes = fromBase64(encoded);
  const inputs: number[] = [];
  let pos = 0;
  const readVarint = (): number => {
    let v = 0;
    let scale = 1;
    for (let n = 0; n < MAX_VARINT_BYTES; n++) {
      const b = bytes[pos++];
      if (b === undefined) throw new Error('decodeInputs: truncated varint');
      if (n > 0 && b === 0) throw new Error('decodeInputs: over-long varint');
      v += (b & 0x7f) * scale;
      if (b < 0x80) return v;
      scale *= 0x80;
    }
    throw new Error('decodeInputs: varint longer than 5 bytes');
  };
  while (pos < bytes.length) {
    const value = readVarint();
    const count = readVarint();
    if (!isValidInput(value)) throw new Error(`decodeInputs: invalid input value ${value}`);
    if (count < 1) throw new Error('decodeInputs: run count is 0');
    if (inputs.length + count > MAX_TICKS) {
      throw new Error(`decodeInputs: more than ${MAX_TICKS} inputs`);
    }
    for (let k = 0; k < count; k++) inputs.push(value);
  }
  return inputs;
}

// ── Base64 (RFC 4648, standard alphabet, padded) ─────────────────────────────

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const LOOKUP: ReadonlyMap<string, number> = new Map([...ALPHABET].map((c, i) => [c, i]));

export function toBase64(bytes: readonly number[]): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const b1 = bytes[i + 1];
    const b2 = bytes[i + 2];
    const n = (b0 << 16) | ((b1 ?? 0) << 8) | (b2 ?? 0);
    out += ALPHABET[(n >>> 18) & 63];
    out += ALPHABET[(n >>> 12) & 63];
    out += b1 === undefined ? '=' : ALPHABET[(n >>> 6) & 63];
    out += b2 === undefined ? '=' : ALPHABET[n & 63];
  }
  return out;
}

export function fromBase64(s: string): number[] {
  if (s.length % 4 !== 0) throw new Error('base64: length is not a multiple of 4');
  const bytes: number[] = [];
  for (let i = 0; i < s.length; i += 4) {
    const last = i + 4 === s.length;
    const pad = last ? (s.endsWith('==') ? 2 : s.endsWith('=') ? 1 : 0) : 0;
    let n = 0;
    for (let k = 0; k < 4; k++) {
      const c = s[i + k] ?? '';
      const v = k >= 4 - pad ? 0 : LOOKUP.get(c);
      if (v === undefined) throw new Error(`base64: bad character at ${i + k}`);
      n = (n << 6) | v;
    }
    // Bits under the padding must be zero, so every byte string has exactly one encoding.
    if ((pad === 1 && (n & 0xff) !== 0) || (pad === 2 && (n & 0xffff) !== 0)) {
      throw new Error('base64: non-zero padding bits');
    }
    bytes.push((n >>> 16) & 0xff);
    if (pad < 2) bytes.push((n >>> 8) & 0xff);
    if (pad < 1) bytes.push(n & 0xff);
  }
  return bytes;
}
