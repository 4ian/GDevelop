// @flow

const PRIME32_1 = 0x9e3779b1;
const PRIME32_2 = 0x85ebca77;
const PRIME32_3 = 0xc2b2ae3d;
const PRIME32_4 = 0x27d4eb2f;
const PRIME32_5 = 0x165667b1;

const rotateLeft = (value: number, bits: number): number =>
  (value << bits) | (value >>> (32 - bits));

const readUint32 = (bytes: Uint8Array, index: number): number =>
  bytes[index] |
  (bytes[index + 1] << 8) |
  (bytes[index + 2] << 16) |
  (bytes[index + 3] << 24);

const round = (accumulator: number, input: number): number =>
  Math.imul(
    rotateLeft((accumulator + Math.imul(input, PRIME32_2)) | 0, 13),
    PRIME32_1
  );

/**
 * Compute the 32 bits xxHash (XXH32) of the UTF-8 encoding of a string.
 *
 * This gives the same result as the `xxhashjs` package, which emulates unsigned
 * 32 bits integers with objects and so is much slower (noticeably when hashing
 * all the generated code of the extensions of a project).
 */
export const computeXxHash32 = (text: string, seed: number): number => {
  const bytes = new TextEncoder().encode(text);
  const length = bytes.length;
  let index = 0;
  let hash;

  if (length >= 16) {
    let v1 = (seed + PRIME32_1 + PRIME32_2) | 0;
    let v2 = (seed + PRIME32_2) | 0;
    let v3 = seed | 0;
    let v4 = (seed - PRIME32_1) | 0;
    for (; index <= length - 16; index += 16) {
      v1 = round(v1, readUint32(bytes, index));
      v2 = round(v2, readUint32(bytes, index + 4));
      v3 = round(v3, readUint32(bytes, index + 8));
      v4 = round(v4, readUint32(bytes, index + 12));
    }
    hash =
      (rotateLeft(v1, 1) +
        rotateLeft(v2, 7) +
        rotateLeft(v3, 12) +
        rotateLeft(v4, 18)) |
      0;
  } else {
    hash = (seed + PRIME32_5) | 0;
  }

  hash = (hash + length) | 0;

  for (; index <= length - 4; index += 4) {
    hash = (hash + Math.imul(readUint32(bytes, index), PRIME32_3)) | 0;
    hash = Math.imul(rotateLeft(hash, 17), PRIME32_4);
  }
  for (; index < length; index++) {
    hash = (hash + Math.imul(bytes[index], PRIME32_5)) | 0;
    hash = Math.imul(rotateLeft(hash, 11), PRIME32_1);
  }

  hash = Math.imul(hash ^ (hash >>> 15), PRIME32_2);
  hash = Math.imul(hash ^ (hash >>> 13), PRIME32_3);
  return (hash ^ (hash >>> 16)) >>> 0;
};
