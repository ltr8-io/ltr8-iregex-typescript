import { describe, expect, it } from 'vitest';
import { hostGeneralCategory } from '../src/hostCategories.js';
import { parseIRegex } from '../src/index.js';

/**
 * RFC 9485 matches sequences of Unicode scalar values, so an input holding a lone surrogate
 * matches no pattern, however permissive, and the category source is never asked about one.
 */
describe('an I-Regexp input holding a lone surrogate', () => {
  const permissive = ['.', '.*', '\\p{C}', '\\P{L}', '[^a]', '[\\p{C}a]*', '.*a', 'a?.?'];

  it.each(['\uD800', '\uDFFF', 'a\uD800', '\uDC00a', '\uDC00\uD83D', 'a\uD83D', '\uD83D\uD83D'])(
    'matches no pattern: %j',
    (input) => {
      for (const pattern of permissive) {
        expect(parseIRegex(pattern).matches(input), pattern).toBe(false);
      }
    },
  );

  it('reads a pair as one code point', () => {
    expect(parseIRegex('.').matches('\uD83D\uDE00')).toBe(true);
    expect(parseIRegex('\\p{So}').matches('\uD83D\uDE00')).toBe(true);
    expect(parseIRegex('..').matches('\uD83D\uDE00')).toBe(false);
  });

  it('never asks the category source about one', () => {
    const asked = new Set<number>();
    const regex = parseIRegex('\\p{L}*\\p{C}*', (cp) => {
      asked.add(cp);
      return hostGeneralCategory(cp);
    });
    expect(regex.matches('ab\uD800c')).toBe(false);
    expect(regex.matches('\uDC00')).toBe(false);
    expect([...asked].sort()).toEqual([0x61, 0x62]);
  });
});
