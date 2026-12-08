import { describe, expect, it } from 'vitest';
import { IRegexSyntaxError } from '../src/errors.js';
import { parseIRegex } from '../src/index.js';
import type {
  Alternation,
  AnyChar,
  CategoryEscape,
  CharClass,
  ClassRange,
  Literal,
  Repeat,
  Sequence,
} from '../src/parse.js';
import { parseTree } from '../src/parse.js';

/**
 * `parseTree`: parsing and subset-validating I-Regexp (RFC 9485 §3). Proves the interoperable
 * subset is accepted, that constructs outside it (the whole point of the pin) are rejected, and
 * that a few AST shapes and I-Regexp's own semantic quirks (anchors are literals) come out right.
 * Where each refusal is reported is `regex-refusal-position.test.ts`'s.
 */
describe('I-Regexp parsing (RFC 9485 §3)', () => {
  it('accepts every pattern in the interoperable subset', () => {
    const valid = [
      '', // empty matches the empty string
      'abc',
      'a|b|c',
      '(a|b)c',
      'colou?r',
      'a*',
      'a+',
      'b?',
      '(ab)+',
      'a{3}',
      'a{2,4}',
      'a{2,}',
      '[a-z]',
      '[A-Za-z0-9]',
      '[^0-9]',
      '[abc]',
      '[-a]',
      '[a-]', // '-' as first/last member is a literal
      '[a.]', // '.' inside a class is a literal
      '.',
      '\\.',
      '\\(',
      '\\\\',
      '\\?',
      '\\p{L}',
      '\\P{Nd}',
      '\\p{Lu}\\p{Ll}*',
      '[\\p{L}\\p{Nd}_]',
      '192\\.168\\.0\\.1',
      'café', // combining/accented letters are ordinary literals
      '😀+', // a supplementary-plane code point is a single atom
    ];
    for (const pattern of valid) {
      expect(() => parseTree(pattern), pattern).not.toThrow();
    }
  });

  it('rejects every construct RFC 9485 §3 excludes from the interoperable subset', () => {
    const invalid = [
      '\\d',
      '\\w',
      '\\s',
      '\\D', // no multi-character escapes
      'a**',
      'a*?',
      '*abc', // stray / non-greedy quantifiers
      '(?:a)',
      '(?=a)', // no non-capturing groups or lookaround
      '\\1',
      '\\b', // no back-references or word boundaries
      '[a-z-[aeiou]]', // no character-class subtraction
      '[]',
      '[^]', // empty / empty-negated class
      '\\p{IsBasicLatin}', // no Unicode blocks
      '\\p{Foo}',
      '\\p{ll}', // not a valid, case-sensitive category
      '\\pL', // \p must be \p{...}
      'a{2,1}', // range out of order
      'a{',
      '(',
      'a)',
      '[a',
      '\\',
      '\\p{L', // malformed
    ];
    for (const pattern of invalid) {
      expect(() => parseTree(pattern), pattern).toThrow(IRegexSyntaxError);
    }
  });

  it('treats ^ and $ as ordinary literal characters, never assertions', () => {
    // I-Regexp has no anchors (RFC 9485 §3.1's ABNF admits no anchor production at all).
    expect(parseTree('^')).toEqual({
      kind: 'literal',
      codePoint: 0x5e,
      position: 0,
    } satisfies Literal);
    expect(parseTree('$')).toEqual({
      kind: 'literal',
      codePoint: 0x24,
      position: 0,
    } satisfies Literal);
  });

  it('builds the expected AST shapes, each node at the position of its first code point', () => {
    expect(parseTree('a{2,4}')).toEqual({
      kind: 'repeat',
      atom: { kind: 'literal', codePoint: 0x61, position: 0 },
      min: 2,
      max: 4,
      position: 1,
    } satisfies Repeat);

    const alt = parseTree('ab|cd') as Alternation;
    expect(alt.kind).toBe('alternation');
    expect(alt.alternatives).toHaveLength(2);
    expect(alt.bars).toEqual([2]);
    expect((alt.alternatives[0] as Sequence).kind).toBe('sequence');

    const cls = parseTree('[^a-z0]') as CharClass;
    expect(cls.kind).toBe('char-class');
    expect(cls.negated).toBe(true);
    expect(cls.members[0]).toEqual({
      kind: 'class-range',
      low: 0x61,
      high: 0x7a,
    } satisfies ClassRange);
    expect(cls.members[1]).toEqual({
      kind: 'literal',
      codePoint: 0x30,
      position: 5,
    } satisfies Literal);

    expect((parseTree('x\\P{Nd}') as Sequence).pieces[1]).toEqual({
      kind: 'category-escape',
      category: 'Nd',
      complement: true,
      position: 1,
    } satisfies CategoryEscape);
    expect(parseTree('.')).toEqual({ kind: 'any-char', position: 0 } satisfies AnyChar);
    expect(parseTree('\\n')).toEqual({
      kind: 'literal',
      codePoint: 0x0a,
      position: 0,
    } satisfies Literal);
    expect(parseTree('[\\]\\-\\\\]')).toEqual({
      kind: 'char-class',
      negated: false,
      members: [
        { kind: 'literal', codePoint: 0x5d, position: 1 },
        { kind: 'literal', codePoint: 0x2d, position: 3 },
        { kind: 'literal', codePoint: 0x5c, position: 5 },
      ],
      position: 0,
    } satisfies CharClass);
  });

  it('keeps the pattern as it was passed', () => {
    expect(parseIRegex('[A-Z]{3}-[0-9]{4}').pattern).toBe('[A-Z]{3}-[0-9]{4}');
  });

  it('refuses a category name outside the 36 RFC 9485 admits', () => {
    // Checked at parse time, so a bad category is a syntax error, not a silently-empty match set.
    expect(() => parseTree('\\p{Cs}')).toThrow(IRegexSyntaxError); // Cs (surrogate) is excluded
    expect(() => parseTree('\\p{LC}')).toThrow(IRegexSyntaxError); // nor is Cased_Letter admitted
    expect(() => parseTree('\\p{Greek}')).toThrow(IRegexSyntaxError);
  });
});
