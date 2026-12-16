import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { canonicalJson, hashInput, sha256Hex } from './hash';

describe('sha256Hex', () => {
  it('matches the standard test vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq')).toBe(
      '248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1',
    );
  });

  it('agrees with Node’s implementation for many lengths and non-ASCII text', () => {
    for (let n = 0; n <= 200; n += 1) {
      const s = 'é€𝄞x'.repeat(Math.ceil(n / 4)).slice(0, n) + String(n);
      expect(sha256Hex(s), `length ${n}`).toBe(createHash('sha256').update(s, 'utf8').digest('hex'));
    }
  });
});

describe('canonical JSON and input hash', () => {
  it('does not depend on object key order, at any depth', () => {
    const a = { b: 1, a: { y: [1, { q: 'x', p: null }], x: true } };
    const b = { a: { x: true, y: [1, { p: null, q: 'x' }] }, b: 1 };
    expect(canonicalJson(a)).toBe(canonicalJson(b));
    expect(hashInput(a)).toBe(hashInput(b));
  });

  it('distinguishes different values and keeps array order significant', () => {
    expect(hashInput({ a: '1' })).not.toBe(hashInput({ a: 1 }));
    expect(hashInput([1, 2])).not.toBe(hashInput([2, 1]));
    expect(hashInput({ a: null })).not.toBe(hashInput({}));
  });

  it('ignores undefined properties and rejects values it cannot represent', () => {
    expect(hashInput({ a: 1, b: undefined })).toBe(hashInput({ a: 1 }));
    expect(() => hashInput({ a: Number.NaN })).toThrow();
    expect(() => hashInput({ a: Infinity })).toThrow();
  });
});
