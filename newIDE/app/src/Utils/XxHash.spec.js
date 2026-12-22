// @flow
import xxhashjs from 'xxhashjs';
import { TextEncoder } from 'util';
import { computeXxHash32 } from './XxHash';

describe('computeXxHash32', () => {
  const originalTextEncoder = global.TextEncoder;
  beforeAll(() => {
    // Not provided by the environment running the tests.
    if (!global.TextEncoder) global.TextEncoder = TextEncoder;
  });
  afterAll(() => {
    global.TextEncoder = originalTextEncoder;
  });

  it('gives the same hashes as xxhashjs', () => {
    const text = 'gdjs.evtsExt__Été__日本語.func = "🎮🕹️"; // Some code.\n'.repeat(
      5
    );
    for (let length = 0; length <= text.length; length++) {
      // Don't cut a character stored as a surrogate pair.
      if (/[\uD800-\uDBFF]/.test(text.charAt(length - 1))) continue;

      const slicedText = text.slice(0, length);
      for (const seed of [0, 0xabcd, 0xffffffff]) {
        expect(computeXxHash32(slicedText, seed)).toBe(
          xxhashjs.h32(slicedText, seed).toNumber()
        );
      }
    }
  });
});
