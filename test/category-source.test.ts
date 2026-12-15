import { describe, expect, it } from 'vitest';
import { hostGeneralCategory } from '../src/hostCategories.js';
import { parseIRegex } from '../src/index.js';
import { REGEX_CATEGORIES } from '../src/regexCategory.js';

/**
 * A caller's source of general categories judges `\p{..}` in place of the host; it is asked only
 * when a category escape is tested, and an answer that is no two-letter category a
 * scalar value can have is refused by `matches`.
 */
describe('an I-Regexp category source', () => {
  it('judges in place of the host', () => {
    const upper = parseIRegex('\\p{Lu}+', () => 'Lu');
    expect(upper.matches('abc')).toBe(true);
    const digits = parseIRegex('[\\p{N}x]', (cp) => (cp === 0x71 ? 'No' : 'Lo'));
    expect(digits.matches('q')).toBe(true);
    expect(digits.matches('1')).toBe(false);
    expect(digits.matches('x')).toBe(true);
  });

  it('is asked only when a category escape is tested', () => {
    let asked = 0;
    const regex = parseIRegex('[a-z]+(\\p{Nd})?', (cp) => {
      asked++;
      return hostGeneralCategory(cp);
    });
    expect(asked).toBe(0);
    expect(regex.matches('abc')).toBe(true);
    expect(asked).toBe(2); // 'b' and 'c': at 'a' no thread stands at the escape
    expect(regex.matches('1abc')).toBe(false);
    expect(asked).toBe(2);
  });

  it('may answer every two-letter category', () => {
    const leaves = REGEX_CATEGORIES.filter((name) => name.length === 2);
    expect(leaves).toHaveLength(29);
    for (const answer of leaves) {
      expect(parseIRegex('\\p{Lu}', () => answer).matches('a'), answer).toBe(answer === 'Lu');
      expect(parseIRegex('\\P{L}', () => answer).matches('a'), answer).toBe(
        !answer.startsWith('L'),
      );
    }
  });

  it.each(['Cs', 'L', 'lu', '', 'LC', 'Greek'])(
    'is refused an answer that is no two-letter category of a scalar value: %j',
    (answer) => {
      const regex = parseIRegex('a|b\\p{L}', () => answer);
      expect(regex.matches('a')).toBe(true);
      expect(() => regex.matches('b\u00E9')).toThrow(
        new RangeError(
          `the general category source returned '${answer}' for U+00E9, which is not a two-letter` +
            ' general category other than Cs',
        ),
      );
    },
  );

  /**
   * An answer is the caller's own data, shown whole in single quotes as every port shows it, with
   * what could break, forge or reorder a log line written `\uXXXX`.
   */
  it('shows an answer it refuses whole, escaping what could break a log line', () => {
    const answer = `L\u202E\n"${'x'.repeat(50)}\uD800`;
    const regex = parseIRegex('\\p{L}', () => answer);
    expect(() => regex.matches('z')).toThrow(
      new RangeError(
        `the general category source returned 'L\\u202E\\u000A"${'x'.repeat(50)}\\uD800' for ` +
          'U+007A, which is not a two-letter general category other than Cs',
      ),
    );
  });

  it('is refused an answer that is no string', () => {
    const regex = parseIRegex('\\p{L}', () => 1 as unknown as string);
    expect(() => regex.matches('z')).toThrow(
      new RangeError(
        'the general category source returned a value of type number for U+007A, which is not a' +
          ' two-letter general category other than Cs',
      ),
    );
  });

  it('lets an error from the source propagate', () => {
    const regex = parseIRegex('\\p{L}', (cp) => {
      throw new TypeError(`no table for U+${cp.toString(16)}`);
    });
    expect(() => regex.matches('z')).toThrow(new TypeError('no table for U+7a'));
  });
});
