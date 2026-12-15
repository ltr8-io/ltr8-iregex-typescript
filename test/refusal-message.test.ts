import { describe, expect, it } from 'vitest';
import { IRegexConstraintError, iregexParser, parseIRegex } from '../src/index.js';
import { matcherOfAny, refusal } from './helpers.js';

function escapeOf(codePoint: number): string {
  return `\\u${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
}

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
 * A refusal's `message` and `description` can be logged whatever the pattern: what they quote of
 * it is ltr8-unicode-units' quotation, each control, separator, lone surrogate, `"` and invisible
 * character escaped by its frozen set, so it cannot break, forge or reorder a line. The message
 * quotes at most 40 code points, while `pattern` is the pattern whole.
 */
describe('what an I-Regexp refusal says', () => {
  const messages: readonly (readonly [pattern: string, message: string])[] = [
    [
      'ok\n[INFO] forged log line\n\\d',
      "'\\d' is not a valid I-Regexp escape (at position 26 in" +
        ' "ok\\u000A[INFO] forged log line\\u000A\\d")',
    ],
    // RFC 9485's character ranges exclude the surrogates, so a lone one is no character of a pattern.
    ['\uD800', 'unexpected \'\\uD800\' where an atom was expected (at position 0 in "\\uD800")'],
    ['a\uDC00', 'unexpected \'\\uDC00\' where an atom was expected (at position 1 in "a\\uDC00")'],
    [
      '[\uD800]',
      '\'\\uD800\' is not valid inside a character class (at position 1 in "[\\uD800]")',
    ],
    ['\\\u2028', '\'\\\\u2028\' is not a valid I-Regexp escape (at position 0 in "\\\\u2028")'],
    [
      '[\\t-\u0001]',
      'character range \'\\u0009-\\u0001\' is out of order (at position 1 in "[\\t-\\u0001]")',
    ],
    [
      '\\p{L\r}',
      '\'\\p{L\\u000D}\' is not a valid I-Regexp Unicode category (at position 0 in "\\p{L\\u000D}")',
    ],
    [
      `\\p{${'X'.repeat(1000)}}`,
      `'\\p{${'X'.repeat(16)}...}' is not a valid I-Regexp Unicode category (at position 0 in` +
        ` "\\p{${'X'.repeat(37)}...")`,
    ],
    // A right-to-left override would display what follows it backwards, the rest of the message included.
    ['\u202E\\d', '\'\\d\' is not a valid I-Regexp escape (at position 1 in "\\u202E\\d")'],
    // Printable characters outside ASCII are shown as they are.
    [
      '\u00E9\u00A0\u{1F600}\\d',
      '\'\\d\' is not a valid I-Regexp escape (at position 3 in "\u00E9\u00A0\u{1F600}\\d")',
    ],
    // A `"` of the pattern cannot end the quotation early.
    ['"\\d', '\'\\d\' is not a valid I-Regexp escape (at position 1 in "\\u0022\\d")'],
  ];

  it.each(messages)('quotes the pattern shown safely: %j', (pattern, message) => {
    const e = refusal(pattern);
    expect(e.message).toBe(message);
    expect(e.pattern).toBe(pattern);
  });

  /** Each code point that can end or forge a line of a log, in a pattern and in a description. */
  it.each([0x00, 0x09, 0x0a, 0x0b, 0x0c, 0x0d, 0x1b, 0x1f, 0x7f, 0x80, 0x85, 0x9f, 0x2028, 0x2029])(
    'shows U+%s, which can break a line, as its escape',
    (codePoint) => {
      const c = String.fromCodePoint(codePoint);
      const shown = escapeOf(codePoint);
      const e = refusal(`${c}\\${c}`);
      expect(e.description).toBe(`'\\${shown}' is not a valid I-Regexp escape`);
      expect(e.message).toBe(`${e.description} (at position 1 in "${shown}\\${shown}")`);
      expect(e.message.includes(c)).toBe(false);
    },
  );

  /**
   * Each code point with Unicode's Bidi_Control property, which changes the order the text about
   * it is shown in, and invisible characters the frozen set escapes beside them: the zero width
   * joiner, a code point reserved among the invisible operators, a deprecated format character,
   * and the Hangul fillers.
   */
  it.each([
    0x061c, 0x200d, 0x200e, 0x200f, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2065, 0x2066, 0x2067,
    0x2068, 0x2069, 0x206a, 0x115f, 0x1160, 0x3164, 0xffa0,
  ])('shows the invisible U+%s as its escape', (codePoint) => {
    const c = String.fromCodePoint(codePoint);
    const shown = escapeOf(codePoint);
    const e = refusal(`${c}\\${c}`);
    expect(e.description).toBe(`'\\${shown}' is not a valid I-Regexp escape`);
    expect(e.message).toBe(`${e.description} (at position 1 in "${shown}\\${shown}")`);
    expect(e.message.includes(c)).toBe(false);
  });

  /** The code points on either side of the escaped ranges, none of which hides or reorders text. */
  it.each([0x061b, 0x061d, 0x200a, 0x2010, 0x202f, 0x2070, 0x115e, 0x1161, 0x3163, 0x3165, 0xffa1])(
    'shows U+%s, beside an escaped range, as it is',
    (codePoint) => {
      const c = String.fromCodePoint(codePoint);
      const e = refusal(`${c}\\${c}`);
      expect(e.description).toBe(`'\\${c}' is not a valid I-Regexp escape`);
      expect(e.message).toBe(`${e.description} (at position 1 in "${c}\\${c}")`);
    },
  );

  /** A category name a description quotes is written as the pattern is. */
  it.each([
    ['\u0007', '\\u0007'],
    ['\u202E', '\\u202E'],
    ['\u3164', '\\u3164'],
    ['\u{E0001}', '\\u{E0001}'],
    ['\uD800', '\\uD800'],
    ['"', '\\u0022'],
    ['\\', '\\'],
    ['\\u', '\\u005Cu'],
    ['X'.repeat(16), 'X'.repeat(16)],
    ['\u00E9', '\u00E9'],
  ])('writes the category name %j as %j', (name, shown) => {
    expect(refusal(`\\p{${name}}`).description).toBe(
      `'\\p{${shown}}' is not a valid I-Regexp Unicode category`,
    );
  });
});

/**
 * The quotation's one change for a pattern: a backslash is written as itself, and as `\u005C`
 * only where the next character of the quotation is a `u`, so that every escape of a pattern reads
 * as written and every `\u` of a message is the quotation's own.
 */
describe('a backslash in an I-Regexp refusal', () => {
  it('is written as itself before anything but a u', () => {
    expect(refusal('\\d{4}').message).toBe(
      '\'\\d\' is not a valid I-Regexp escape (at position 0 in "\\d{4}")',
    );
    expect(refusal('a\\').message).toBe('trailing \'\\\' escape (at position 1 in "a\\")');
    expect(refusal('[\\\\-,]').message).toBe(
      'character range \'\\-,\' is out of order (at position 1 in "[\\\\-,]")',
    );
    // Before an escape of the quotation's own, the backslash is still itself.
    expect(refusal('\\"').message).toBe(
      '\'\\\\u0022\' is not a valid I-Regexp escape (at position 0 in "\\\\u0022")',
    );
  });

  it('is written \\u005C before a u, in the pattern and in a description', () => {
    expect(refusal('\\u0041').message).toBe(
      '\'\\u005Cu\' is not a valid I-Regexp escape (at position 0 in "\\u005Cu0041")',
    );
    expect(refusal('[\\u]').description).toBe("'\\u005Cu' is not a valid I-Regexp escape");
    expect(refusal('\\p{\\u}').description).toBe(
      "'\\p{\\u005Cu}' is not a valid I-Regexp Unicode category",
    );
  });

  it('is written as itself where the window cuts the u after it off', () => {
    const pattern = `\\d${'a'.repeat(37)}\\u`;
    expect(refusal(pattern).message).toBe(
      `'\\d' is not a valid I-Regexp escape (at position 0 in "\\d${'a'.repeat(37)}\\...")`,
    );
  });
});

/**
 * A syntax error quotes the 40 code points from `max(0, min(position - 20, length - 40))`, with
 * `...` inside the quotes at each end cut off; a constraint error quotes from the start.
 */
describe('the window of a long I-Regexp pattern', () => {
  const smile = '\u{1F600}';
  const windows: readonly (readonly [pattern: string, position: number, shown: string])[] = [
    // At most 40 code points, quoted whole.
    [`${'a'.repeat(38)}\\d`, 38, `${'a'.repeat(38)}\\d`],
    [`${smile.repeat(38)}\\d`, 38, `${smile.repeat(38)}\\d`],
    // Cut at the start.
    [`${'a'.repeat(39)}\\d`, 39, `...${'a'.repeat(38)}\\d`],
    [`${'a'.repeat(1_000_000)}\\d`, 1_000_000, `...${'a'.repeat(38)}\\d`],
    // Cut at the end.
    [`\\d${'b'.repeat(100)}`, 0, `\\d${'b'.repeat(38)}...`],
    [`${'a'.repeat(20)}\\d${'b'.repeat(19)}`, 20, `${'a'.repeat(20)}\\d${'b'.repeat(18)}...`],
    // Cut at both ends, the position at the window's middle.
    [`${'a'.repeat(100)}\\d${'b'.repeat(100)}`, 100, `...${'a'.repeat(20)}\\d${'b'.repeat(18)}...`],
    [`${'a'.repeat(21)}\\d${'b'.repeat(19)}`, 21, `...${'a'.repeat(20)}\\d${'b'.repeat(18)}...`],
    // A supplementary character at either edge is whole: one code point, two UTF-16 units.
    [`${smile.repeat(100)}\\d`, 100, `...${smile.repeat(38)}\\d`],
    [`\\d${smile.repeat(50)}`, 0, `\\d${smile.repeat(38)}...`],
    [
      `${smile.repeat(30)}\\d${smile.repeat(30)}`,
      30,
      `...${smile.repeat(20)}\\d${smile.repeat(18)}...`,
    ],
  ];

  /** The longest is longer than any parser admits. */
  it.each(windows.map((row, index) => [index, ...row] as const))(
    'quotes long pattern %i about the position',
    (_index, pattern, position, shown) => {
      const e = refusal(pattern, matcherOfAny);
      expect(e.position).toBe(position);
      expect(e.message).toBe(
        `'\\d' is not a valid I-Regexp escape (at position ${String(position)} in "${shown}")`,
      );
      expect(e.pattern).toBe(pattern);
    },
  );

  it('quotes a pattern refused for its expansion about the position', () => {
    expect(refusal(`${'x'.repeat(70)}a{200000}`).message).toBe(
      `pattern expands to too many states to compile (at position 71 in "...${'x'.repeat(31)}a{200000}")`,
    );
  });

  it('quotes a pattern refused for its length from its start', () => {
    const longest = constraintRefusal(`${'a'.repeat(1023)}\\d`);
    expect(longest.message).toBe(
      `pattern is longer than the maximum length of 1024 in code points (in "${'a'.repeat(40)}...")`,
    );
    const backslashed = constraintRefusal(`\\d${smile.repeat(1023)}`);
    expect(backslashed.message).toBe(
      `pattern is longer than the maximum length of 1024 in code points (in "\\d${smile.repeat(38)}...")`,
    );
    const short = constraintRefusal('\\u0041', iregexParser({ minLength: 10 }).parse);
    expect(short.message).toBe(
      'pattern is shorter than the minimum length of 10 in code points (in "\\u005Cu0041")',
    );
  });
});
