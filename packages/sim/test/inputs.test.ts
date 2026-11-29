import { describe, expect, it } from 'vitest';
import { MAX_TICKS } from '../src/constants';
import {
  INPUT_LIMIT,
  decodeInputs,
  encodeInputs,
  fromBase64,
  isValidInput,
  packInput,
  toBase64,
  unpackInput,
  type Input,
} from '../src/inputs';
import { createRng, nextInt } from '../src/rng';
import { Dir, Gadget } from '../src/types';

const none: Input = {
  dir: 0,
  sneak: false,
  run: false,
  interact: false,
  gadget: 0,
  targetX: 0,
  targetY: 0,
};

describe('packInput / unpackInput', () => {
  it('puts each field in its documented bits', () => {
    expect(packInput(none)).toBe(0);
    expect(packInput({ ...none, dir: Dir.NW })).toBe(8);
    expect(packInput({ ...none, sneak: true })).toBe(1 << 4);
    expect(packInput({ ...none, run: true })).toBe(1 << 5);
    expect(packInput({ ...none, interact: true })).toBe(1 << 6);
    expect(packInput({ ...none, gadget: Gadget.Cutter })).toBe(4 << 7);
    expect(packInput({ ...none, targetX: 255 })).toBe(255 << 10);
    expect(packInput({ ...none, targetY: 255 })).toBe(255 << 18);
  });

  it('round-trips every field at its extremes and fits under 2^26', () => {
    const full: Input = {
      dir: 8,
      sneak: true,
      run: true,
      interact: true,
      gadget: 4,
      targetX: 255,
      targetY: 255,
    };
    const n = packInput(full);
    expect(n).toBeLessThan(INPUT_LIMIT);
    expect(n).toBeGreaterThan(0);
    expect(unpackInput(n)).toEqual(full);
    expect(unpackInput(0)).toEqual(none);
  });

  it('round-trips random inputs', () => {
    const rng = createRng(7);
    for (let i = 0; i < 2000; i++) {
      const inp: Input = {
        dir: nextInt(rng, 9),
        sneak: nextInt(rng, 2) === 1,
        run: nextInt(rng, 2) === 1,
        interact: nextInt(rng, 2) === 1,
        gadget: nextInt(rng, 5),
        targetX: nextInt(rng, 256),
        targetY: nextInt(rng, 256),
      };
      const n = packInput(inp);
      expect(isValidInput(n)).toBe(true);
      expect(unpackInput(n)).toEqual(inp);
    }
  });

  it('rejects out-of-range fields', () => {
    expect(() => packInput({ ...none, dir: 9 })).toThrow(RangeError);
    expect(() => packInput({ ...none, dir: -1 })).toThrow(RangeError);
    expect(() => packInput({ ...none, gadget: 5 })).toThrow(RangeError);
    expect(() => packInput({ ...none, targetX: 256 })).toThrow(RangeError);
    expect(() => packInput({ ...none, targetY: 1.5 })).toThrow(RangeError);
  });

  it('isValidInput accepts only what packInput can produce', () => {
    expect(isValidInput(0)).toBe(true);
    expect(isValidInput(INPUT_LIMIT - 1 - (7 << 7) - 7)).toBe(true); // dir 8, gadget 0
    expect(isValidInput(9)).toBe(false); // dir 9
    expect(isValidInput(5 << 7)).toBe(false); // gadget 5
    expect(isValidInput(INPUT_LIMIT)).toBe(false);
    expect(isValidInput(-1)).toBe(false);
    expect(isValidInput(0.5)).toBe(false);
  });
});

describe('base64', () => {
  it('matches the RFC 4648 test vectors', () => {
    const vectors: [string, string][] = [
      ['', ''],
      ['f', 'Zg=='],
      ['fo', 'Zm8='],
      ['foo', 'Zm9v'],
      ['foob', 'Zm9vYg=='],
      ['fooba', 'Zm9vYmE='],
      ['foobar', 'Zm9vYmFy'],
    ];
    for (const [text, b64] of vectors) {
      const bytes = [...text].map((c) => c.charCodeAt(0));
      expect(toBase64(bytes)).toBe(b64);
      expect(fromBase64(b64)).toEqual(bytes);
    }
    expect(toBase64([0xfb, 0xff])).toBe('+/8=');
  });

  it('rejects malformed strings', () => {
    expect(() => fromBase64('Zg=')).toThrow(); // length
    expect(() => fromBase64('Z!==')).toThrow(); // bad character
    expect(() => fromBase64('Zg==Zg==')).toThrow(); // padding mid-string
    expect(() => fromBase64('Z===')).toThrow(); // too much padding
    expect(() => fromBase64('Zh==')).toThrow(); // non-zero bits under padding
  });
});

describe('encodeInputs / decodeInputs', () => {
  it('encodes runs as [value, count] varint pairs', () => {
    expect(encodeInputs([])).toBe('');
    expect(decodeInputs('')).toEqual([]);
    // [3,3,3,0] → 03 03 00 01
    expect(fromBase64(encodeInputs([3, 3, 3, 0]))).toEqual([3, 3, 0, 1]);
    // value 200 → C8 01; count 300 → AC 02
    expect(fromBase64(encodeInputs(Array<number>(300).fill(200)))).toEqual([0xc8, 1, 0xac, 2]);
  });

  it('round-trips random sequences, including the largest values', () => {
    const rng = createRng(99);
    for (let r = 0; r < 200; r++) {
      const inputs: number[] = [];
      const len = nextInt(rng, 600);
      while (inputs.length < len) {
        const v = packInput({
          dir: nextInt(rng, 9),
          sneak: nextInt(rng, 2) === 1,
          run: nextInt(rng, 2) === 1,
          interact: nextInt(rng, 2) === 1,
          gadget: nextInt(rng, 5),
          targetX: nextInt(rng, 256),
          targetY: nextInt(rng, 256),
        });
        const hold = 1 + nextInt(rng, 200);
        for (let k = 0; k < hold && inputs.length < len; k++) inputs.push(v);
      }
      expect(decodeInputs(encodeInputs(inputs))).toEqual(inputs);
    }
    const max = INPUT_LIMIT - 1 - (7 << 7) - 7;
    expect(decodeInputs(encodeInputs([max, max, 0, max]))).toEqual([max, max, 0, max]);
  });

  it('keeps a typical 5-minute run under 4 KB', () => {
    const rng = createRng(5);
    const inputs: number[] = [];
    while (inputs.length < 9000) {
      const v = packInput({ ...none, dir: nextInt(rng, 9), run: nextInt(rng, 4) === 0 });
      const hold = 5 + nextInt(rng, 40); // a key held 1/6 s to 1.5 s
      for (let k = 0; k < hold; k++) inputs.push(v);
    }
    expect(encodeInputs(inputs).length).toBeLessThan(4096);
  });

  it('refuses to encode invalid inputs', () => {
    expect(() => encodeInputs([0, 9])).toThrow(RangeError);
    expect(() => encodeInputs([-1])).toThrow(RangeError);
    expect(() => encodeInputs([1.5])).toThrow(RangeError);
  });

  it('rejects malformed encodings', () => {
    const enc = (bytes: number[]): string => toBase64(bytes);
    expect(() => decodeInputs(enc([3]))).toThrow(/truncated/); // value without count
    expect(() => decodeInputs(enc([3, 0x80]))).toThrow(/truncated/); // count cut mid-varint
    expect(() => decodeInputs(enc([3, 0]))).toThrow(/count is 0/);
    expect(() => decodeInputs(enc([9, 1]))).toThrow(/invalid input/); // dir 9
    expect(() => decodeInputs(enc([0x83, 0x00, 1]))).toThrow(/over-long/);
    expect(() => decodeInputs(enc([0x80, 0x80, 0x80, 0x80, 0x80, 1, 1]))).toThrow(/5 bytes/);
    expect(() => decodeInputs('not base64!')).toThrow();
  });

  it('caps the decoded length at MAX_TICKS', () => {
    expect(decodeInputs(encodeInputs(Array<number>(MAX_TICKS).fill(1)))).toHaveLength(MAX_TICKS);
    const tooMany = toBase64([1, 0xff, 0xff, 0xff, 0xff, 0x0f]); // count 2^32 − 1
    expect(() => decodeInputs(tooMany)).toThrow(/more than/);
    expect(() => decodeInputs(encodeInputs(Array<number>(MAX_TICKS + 1).fill(0)))).toThrow(
      /more than/,
    );
  });
});
