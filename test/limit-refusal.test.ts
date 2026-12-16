import { describe, expect, it } from 'vitest';
import {
  IRegexConstraintError,
  IRegexLimitError,
  IRegexSyntaxError,
  iregexParser,
  isIRegexParserError,
  parseIRegex,
} from '../src/index.js';
import type { IRegexParserError } from '../src/index.js';
import { MAX_INSTRUCTIONS, MAX_NESTING, MAX_QUANTITY } from '../src/limits.js';
import { LONGEST } from './helpers.js';

/**
 * Each limit is refused as an `IRegexLimitError` carrying its limit and its figure, through every
 * entry point, apart from the syntax error and the constraint error; and `isIRegexParserError`
 * answers yes for the three kinds and for nothing else.
 */

function thrown(read: () => unknown): unknown {
  try {
    read();
  } catch (caught) {
    return caught;
  }
  throw new Error('nothing thrown');
}

/** Every parse a caller has. */
const parses: readonly (readonly [string, (pattern: string) => unknown])[] = [
  ['parseIRegex', (pattern) => parseIRegex(pattern)],
  ['parseIRegex with a source', (pattern) => parseIRegex(pattern, () => 'Lu')],
  ['iregexParser()', iregexParser().parse],
  ['the longest parser', LONGEST.parse],
  [
    'iregexParser with every option',
    iregexParser({ minLength: 1, maxLength: 2048, generalCategory: () => 'Nd' }).parse,
  ],
];

/** A pattern past each limit within the default length, so that every parse reaches the limit. */
const pastEachLimit = [
  ['EXPANSION', 'a{200000}', 200_000, 'pattern expands to too many states to compile', 1],
  ['EXPANSION', '(a{1000}){1000}', 200_000, 'pattern expands to too many states to compile', 9],
  ['NESTING', `x${'('.repeat(1001)}`, 1000, 'groups are nested too deeply', 1001],
  ['QUANTITY', 'a{2147483648}', 2_147_483_647, 'quantifier is too large', 1],
  ['QUANTITY', 'a{0,2147483648}', 2_147_483_647, 'quantifier is too large', 1],
] as const;

describe('a pattern past a limit', () => {
  for (const [name, parse] of parses) {
    it.each(pastEachLimit)(
      `is refused by ${name} for its limit, %s: %#`,
      (limit, pattern, bound, description, position) => {
        const error = thrown(() => parse(pattern));
        expect(error).toBeInstanceOf(IRegexLimitError);
        expect(error).toBeInstanceOf(RangeError);
        expect(error).not.toBeInstanceOf(IRegexSyntaxError);
        expect(error).not.toBeInstanceOf(IRegexConstraintError);
        const passed = error as IRegexLimitError;
        expect(passed.name).toBe('IRegexLimitError');
        expect(passed.limit).toBe(limit);
        expect(passed.bound).toBe(bound);
        expect(passed.description).toBe(description);
        expect(passed.position).toBe(position);
        expect(passed.message).toBe(`${description} (at position ${String(position)})`);
        expect('cause' in passed).toBe(false);
      },
    );
  }

  it("has the bounds the parser and the compiler judge by, in the suite's order", () => {
    expect(new IRegexLimitError('EXPANSION', 0).bound).toBe(MAX_INSTRUCTIONS);
    expect(new IRegexLimitError('NESTING', 0).bound).toBe(MAX_NESTING);
    expect(new IRegexLimitError('QUANTITY', 0).bound).toBe(MAX_QUANTITY);
    expect([MAX_INSTRUCTIONS, MAX_NESTING, MAX_QUANTITY]).toEqual([200_000, 1000, 2 ** 31 - 1]);
  });

  it('is refused at each bound and not below it', () => {
    expect(LONGEST.parse(`${'('.repeat(1000)}${')'.repeat(1000)}`).matches('')).toBe(true);
    expect(parseIRegex('(a{0,2147483647}){0}').matches('')).toBe(true);
    expect(parseIRegex('a{199999}').matches('a'.repeat(199_999))).toBe(true);
  });

  /** Out of order is a fault of the text, which no reader admits, and no limit. */
  it.each(['a{2147483647,1}', 'a{2,1}'])('is not a quantifier out of order: %s', (pattern) => {
    const error = thrown(() => parseIRegex(pattern));
    expect(error).toBeInstanceOf(IRegexSyntaxError);
    expect((error as IRegexSyntaxError).description).toBe('quantifier bounds are out of order');
  });
});

describe('isIRegexParserError', () => {
  const refused: readonly (readonly [string, () => unknown])[] = [
    ['a syntax error', () => parseIRegex('\\d')],
    ['a pattern too long', () => parseIRegex('a'.repeat(1025))],
    ['a pattern too short', () => iregexParser({ minLength: 2 }).parse('a')],
    ['the expansion limit', () => parseIRegex('a{200000}')],
    ['the nesting limit', () => parseIRegex('('.repeat(1001))],
    ['the quantity limit', () => parseIRegex('a{2147483648}')],
  ];

  it.each(refused)('is true of %s', (_name, read) => {
    expect(isIRegexParserError(thrown(read))).toBe(true);
  });

  it.each([
    ['an Error', new Error('quantifier is too large (at position 1)')],
    ['a RangeError', new RangeError('pattern is longer than the maximum length of 1024')],
    ['a SyntaxError', new SyntaxError('invalid I-Regexp escape (at position 0)')],
    ['a TypeError', new TypeError('minLength is not a number')],
    ['the options refused', thrown(() => iregexParser({ maxLength: 0 }))],
    ['an object of the fields', { name: 'IRegexLimitError', limit: 'NESTING', bound: 1000 }],
    ['a string', 'IRegexSyntaxError'],
    ['undefined', undefined],
    ['null', null],
  ])('is false of %s', (_name, value) => {
    expect(isIRegexParserError(value)).toBe(false);
  });

  /** What a caller writes: the guard, then `instanceof` over the three, and a default arm. */
  function kindOf(error: unknown): string {
    if (!isIRegexParserError(error)) return 'other';
    const refusal: IRegexParserError = error;
    if (refusal instanceof IRegexSyntaxError) return `syntax ${String(refusal.position)}`;
    if (refusal instanceof IRegexConstraintError) {
      return `constraint ${refusal.constraint} ${String(refusal.bound)}`;
    }
    if (refusal instanceof IRegexLimitError) {
      return `limit ${refusal.limit} ${String(refusal.bound)} ${String(refusal.position)}`;
    }
    return 'a later kind';
  }

  it.each([
    ['\\d', 'syntax 0'],
    ['a'.repeat(1025), 'constraint MAX_LENGTH 1024'],
    ['a{200000}', 'limit EXPANSION 200000 1'],
  ])('narrows to the kind a caller switches over: %#', (pattern, kind) => {
    expect(kindOf(thrown(() => parseIRegex(pattern)))).toBe(kind);
  });
});
