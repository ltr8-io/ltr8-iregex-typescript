import { describe, expect, it } from 'vitest';
import { IRegexConstraintError, iregexParser, parseIRegex } from '../src/index.js';
import { limitRefusal, matcherOfAny, refusal } from './helpers.js';

function constraintRefusal(pattern: string, parse: (pattern: string) => unknown = parseIRegex) {
  try {
    parse(pattern);
  } catch (error) {
    if (error instanceof IRegexConstraintError) return error;
    throw error;
  }
  throw new Error(`${JSON.stringify(pattern)} was not refused for its length`);
}

/**
 * A refusal's `message` is its description and position alone, and so can be logged whatever the
 * pattern: no character of the pattern is in it to break, forge or reorder a line, however long
 * the pattern is or wherever it is refused.
 */
describe('what an I-Regexp refusal says', () => {
  const messages: readonly (readonly [pattern: string, message: string])[] = [
    ['ok\n[INFO] forged log line\n\\d', 'invalid I-Regexp escape (at position 26)'],
    // RFC 9485's character ranges exclude the surrogates, so a lone one is no character of a pattern.
    ['\uD800', 'unexpected character where an atom was expected (at position 0)'],
    ['a\uDC00', 'unexpected character where an atom was expected (at position 1)'],
    ['[\uD800]', 'invalid character inside a character class (at position 1)'],
    ['\\\u2028', 'invalid I-Regexp escape (at position 0)'],
    ['[\\t-\u0001]', 'character range is out of order (at position 1)'],
    ['\\p{L\r}', 'invalid I-Regexp Unicode category (at position 0)'],
    [`\\p{${'X'.repeat(1000)}}`, 'invalid I-Regexp Unicode category (at position 0)'],
    // A right-to-left override would display what follows it backwards, the rest of the message included.
    ['\u202E\\d', 'invalid I-Regexp escape (at position 1)'],
    ['\u00E9\u00A0\u{1F600}\\d', 'invalid I-Regexp escape (at position 3)'],
    ['"\\d', 'invalid I-Regexp escape (at position 1)'],
    ['\\u0041', 'invalid I-Regexp escape (at position 0)'],
    ['a{4,3}', 'quantifier bounds are out of order (at position 1)'],
  ];

  it.each(messages)('states the reason and the position alone: %j', (pattern, message) => {
    const e = refusal(pattern);
    expect(e.message).toBe(message);
    expect(e.message).toBe(`${e.description} (at position ${String(e.position)})`);
    expect(Object.keys(e).sort()).toEqual(['description', 'name', 'position']);
  });

  /** A limit's message is in the shape of a syntax error's, and holds no more of the pattern. */
  it.each([
    [
      `${'x'.repeat(70)}a{200000}`,
      'pattern expands to too many states to compile (at position 71)',
    ],
    [`\u2028${'('.repeat(1001)}`, 'groups are nested too deeply (at position 1001)'],
    ['\u202Ea{2147483648}', 'quantifier is too large (at position 2)'],
  ])('states the limit and the position alone: %j', (pattern, message) => {
    const e = limitRefusal(pattern);
    expect(e.message).toBe(message);
    expect(e.message).toBe(`${e.description} (at position ${String(e.position)})`);
    expect(Object.keys(e).sort()).toEqual(['bound', 'description', 'limit', 'name', 'position']);
  });

  /**
   * Each code point that can end or forge a line of a log, each with Unicode's Bidi_Control
   * property, and invisible characters beside them, refused where each stands: none of them is in
   * the message or the description.
   */
  it.each([
    0x00, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1b, 0x1f, 0x7f, 0x80, 0x85, 0x9f, 0x2028, 0x2029, 0x061c,
    0x200d, 0x200e, 0x200f, 0x202a, 0x202e, 0x2066, 0x2069, 0x115f, 0x3164, 0xffa0,
  ])('holds nothing of U+%s', (codePoint) => {
    const c = String.fromCodePoint(codePoint);
    const e = refusal(`${c}\\${c}`);
    expect(e.description).toBe('invalid I-Regexp escape');
    expect(e.message).toBe('invalid I-Regexp escape (at position 1)');
  });

  /** A long pattern is not shown at all, so nothing cuts it. */
  it('states the position in a pattern longer than any parser admits', () => {
    const e = refusal(`${'a'.repeat(1_000_000)}\\d`, matcherOfAny);
    expect(e.message).toBe('invalid I-Regexp escape (at position 1000000)');
  });

  it('states the limit of a pattern refused for its length', () => {
    const longest = constraintRefusal(`${'a'.repeat(1023)}\\d`);
    expect(longest.message).toBe(
      'pattern is longer than the maximum length of 1024 in code points',
    );
    expect(longest.message).toBe(longest.description);
    const short = constraintRefusal('\\u0041', iregexParser({ minLength: 10 }).parse);
    expect(short.message).toBe('pattern is shorter than the minimum length of 10 in code points');
    expect(Object.keys(short).sort()).toEqual(['bound', 'constraint', 'description', 'name']);
  });
});
