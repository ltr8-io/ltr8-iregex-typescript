import { describe, expect, it } from 'vitest';
import { limitRefusal, refusal } from './helpers.js';

/**
 * Every refusal the parser makes, each reported at the code-point index of the first code point
 * of the construct refused, a construct cut short by the end of the pattern included.
 */
describe('where an I-Regexp pattern is refused', () => {
  const refusals: readonly (readonly [pattern: string, description: string, position: number])[] = [
    ['a)', 'unexpected closing parenthesis', 1],
    ['*abc', 'unexpected character where an atom was expected', 0],
    ['a**', 'unexpected character where an atom was expected', 2],
    ['a\\', 'trailing backslash', 1],
    ['\\d', 'invalid I-Regexp escape', 0],
    ['ab\\d', 'invalid I-Regexp escape', 2],
    ['[\\d]', 'invalid I-Regexp escape', 1],
    ['\\&', 'invalid I-Regexp escape', 0], // below the lowest metacharacter
    ['[\\~]', 'invalid I-Regexp escape', 1], // above the highest
    ['\\pL', 'expected an opening brace', 0],
    ['\\p{L', 'expected a closing brace', 0],
    ['\\p{', 'expected a closing brace', 0],
    ['\\P{L', 'expected a closing brace', 0],
    ['[\\p{L]', 'expected a closing brace', 1],
    ['\\p{IsGreek}', 'invalid I-Regexp Unicode category', 0],
    ['[a\\p{Foo}]', 'invalid I-Regexp Unicode category', 2],
    ['\\P{Foo}', 'invalid I-Regexp Unicode category', 0],
    ['[a\\P{Foo}]', 'invalid I-Regexp Unicode category', 2],
    ['[a', 'unterminated character class', 0],
    ['[', 'unterminated character class', 0],
    ['x[a-', 'unterminated character class', 1],
    ['[--', 'unterminated character class', 0],
    ['[^-', 'unterminated character class', 0],
    ['[a-b-', 'unterminated character class', 0],
    ['[\\p{L}-', 'unterminated character class', 0],
    ['[a-\\', 'trailing backslash in character class', 3],
    ['[\\p', 'expected an opening brace', 1],
    ['[\\p{', 'expected a closing brace', 1],
    // Refused whatever follows: no range ends at a bare '-'.
    ['[a--]', 'invalid character inside a character class', 3],
    ['[]', 'empty character class', 0],
    ['[^]', 'empty character class', 0],
    ['x[z-a]', 'character range is out of order', 2],
    ['[\\--!]', 'character range is out of order', 1],
    ['[\\', 'trailing backslash in character class', 1],
    ['[a[]', 'invalid character inside a character class', 2],
    ['a{2,1}', 'quantifier bounds are out of order', 1],
    ['a{', 'expected a decimal quantity', 1],
    ['a{,3}', 'expected a decimal quantity', 1],
    ['a{2,x}', 'expected a decimal quantity', 1],
    ['a{2,', 'expected a decimal quantity', 1],
    ['a{2', 'expected a closing brace', 1],
    ['a{2,3', 'expected a closing brace', 1],
    ['(a', 'expected a closing parenthesis', 0],
    ['a(b(c)', 'expected a closing parenthesis', 1],
    ['((a)', 'expected a closing parenthesis', 0],
    // Counted in code points, so a supplementary character is one.
    ['\u{1F600}\\d', 'invalid I-Regexp escape', 1],
  ];

  it.each(refusals)(
    'refuses %j at the first code point of the construct',
    (pattern, description, position) => {
      const e = refusal(pattern);
      expect(e.description).toBe(description);
      expect(e.position).toBe(position);
      expect(e.message).toBe(`${description} (at position ${String(position)})`);
    },
  );

  /** A limit is placed as a syntax error is, at the first code point of the construct. */
  const limits: readonly (readonly [pattern: string, limit: string, position: number])[] = [
    ['a{2147483648}', 'QUANTITY', 1],
    ['a{1,2147483648}', 'QUANTITY', 1],
    ['\u{1F600}a{0,2147483648', 'QUANTITY', 2],
    ['a{200000}', 'EXPANSION', 1],
    ['\u{1F600}a{200000}', 'EXPANSION', 2],
    [`\u{1F600}${'('.repeat(1001)}`, 'NESTING', 1001],
  ];

  it.each(limits)('refuses %j for the limit %s at its construct', (pattern, limit, position) => {
    const e = limitRefusal(pattern);
    expect(e.limit).toBe(limit);
    expect(e.position).toBe(position);
    expect(e.message).toBe(`${e.description} (at position ${String(position)})`);
  });
});
