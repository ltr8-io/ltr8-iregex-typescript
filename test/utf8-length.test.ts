import { describe, expect, it } from 'vitest';

import { isLongerThan, isShorterThan } from '../src/utf8-length.js';

/** The first and the last code point of each width, and the surrogates, a pair or each alone. */
const UNITS = [0, 0x7f, 0x80, 0x7ff, 0x800, 0xffff, 0xd800, 0xdbff, 0xdc00, 0xdfff];

describe('the length of a text in UTF-8', () => {
  /** Every text of up to four, against every limit about its length. */
  it('is judged in bytes', () => {
    const wrong: unknown[] = [];
    let texts = [''];
    for (let size = 0; size <= 4; size++) {
      for (const text of texts) {
        let length = 0;
        for (const character of text) {
          const c = character.codePointAt(0) ?? 0;
          length += c < 0x80 ? 1 : c < 0x800 ? 2 : c < 0x10000 ? 3 : 4;
        }
        for (let limit = 0; limit <= 14; limit++) {
          if (isLongerThan(text, limit) !== length > limit) wrong.push(['longer', text, limit]);
          if (isShorterThan(text, limit) !== length < limit) wrong.push(['shorter', text, limit]);
        }
      }
      if (size < 4) {
        texts = texts.flatMap((text) => UNITS.map((unit) => text + String.fromCharCode(unit)));
      }
    }
    expect(texts).toHaveLength(10_000);
    expect(wrong).toEqual([]);
  });
});
