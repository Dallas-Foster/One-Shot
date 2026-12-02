import { describe, expect, it } from 'vitest';
import {
  ErrorResponse,
  FRIEND_CODE_ALPHABET,
  FriendCode,
  MagicStartRequest,
  MeResponse,
  SessionResponse,
} from '../src/index';

const me = {
  id: '6f1c2a4e-8b7d-4c3a-9e2f-1a2b3c4d5e6f',
  kind: 'guest',
  displayName: 'Guest 1234',
  email: null,
  friendCode: 'AB23CD',
  loot: 0,
  isFounder: false,
  inventory: [{ itemId: 'mask-fox', source: 'loot', acquiredAt: '2026-11-29T12:00:00.000Z' }],
  equipped: { mask: null },
  nameChangeableAt: null,
};

describe('schemas', () => {
  it('accepts a valid session response', () => {
    expect(SessionResponse.parse({ token: 'abc', user: me }).user.kind).toBe('guest');
  });

  it('rejects negative loot and unknown user kinds', () => {
    expect(MeResponse.safeParse({ ...me, loot: -1 }).success).toBe(false);
    expect(MeResponse.safeParse({ ...me, kind: 'admin' }).success).toBe(false);
  });

  it('validates emails for magic links', () => {
    expect(MagicStartRequest.safeParse({ email: 'crew@example.com' }).success).toBe(true);
    expect(MagicStartRequest.safeParse({ email: 'not-an-email' }).success).toBe(false);
    expect(MagicStartRequest.parse({ email: '  Crew@Example.COM ' }).email).toBe(
      'crew@example.com',
    );
  });

  it('friend codes use only the unambiguous alphabet', () => {
    expect(FRIEND_CODE_ALPHABET).not.toMatch(/[01ILO]/);
    expect(FriendCode.safeParse('AB23CD').success).toBe(true);
    expect(FriendCode.safeParse('AB01CD').success).toBe(false);
    expect(FriendCode.safeParse('ABCDE').success).toBe(false);
    for (const ch of FRIEND_CODE_ALPHABET) {
      expect(FriendCode.safeParse(ch.repeat(6)).success).toBe(true);
    }
  });

  it('error bodies carry a known code', () => {
    expect(ErrorResponse.safeParse({ error: 'unauthorized' }).success).toBe(true);
    expect(ErrorResponse.safeParse({ error: 'nope' }).success).toBe(false);
  });
});

describe('MeResponse across deploys', () => {
  it('accepts a profile from a server that predates nameChangeableAt', () => {
    const older = {
      id: '00000000-0000-4000-8000-000000000001',
      kind: 'guest',
      displayName: 'Guest 0001',
      email: null,
      friendCode: 'AB3KQ7',
      loot: 0,
      isFounder: false,
      inventory: [],
      equipped: { mask: null },
    };
    expect(MeResponse.parse(older).nameChangeableAt).toBeNull();
  });
});
