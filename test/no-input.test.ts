import { describe, expect, it } from 'vitest';
import {
  IRegexConstraintError,
  IRegexLimitError,
  IRegexSyntaxError,
  iregexParser,
  parseIRegex,
} from '../src/index.js';

/**
 * A refusal holds nothing of the pattern: no character of it, no quotation, no value made from
 * it, no field of it and no cause. What it says is its reason, its position and the bound or the
 * limit it passed, and a caller that would show the pattern has it.
 */

/** Letters and digits in an order no word of a message holds: a piece of it is the pattern's. */
const SECRET = 'Zq7Wv3KxPm9';
/** A quantifier's bounds, which a message states no more than it does a character. */
const BOUNDS = ['8642', '7531', '18642', '96385274185'];

/** Every three code units of `text`, the least a message could hold of it and show it. */
function piecesOf(text: string): string[] {
  return Array.from({ length: text.length - 2 }, (_, i) => text.slice(i, i + 3));
}

const PIECES = [SECRET, ...BOUNDS].flatMap(piecesOf);

function thrown(read: () => unknown): Error {
  try {
    read();
  } catch (caught) {
    if (caught instanceof Error) return caught;
  }
  throw new Error('nothing thrown');
}

/**
 * Every own property's value, the message and stack among them, and each cause beneath it. Of the
 * stack, the frames are left out: they name this file's lines, whose numbers are no part of the
 * error and could hold a piece of a quantifier's bounds.
 */
function said(error: Error): string[] {
  const out: string[] = [];
  let at: unknown = error;
  while (at instanceof Error) {
    for (const key of Object.getOwnPropertyNames(at)) {
      const value = String((at as unknown as Record<string, unknown>)[key]);
      out.push(key === 'stack' ? value.replace(/\n {4}at .*/g, '') : value);
    }
    at = at.cause;
  }
  return out;
}

function expectNothingOfTheInput(error: Error): void {
  expect('cause' in error).toBe(false);
  for (const text of said(error)) {
    for (const piece of PIECES) expect(text).not.toContain(piece);
  }
}

/** The parses a caller has: the bare function, a parser by default, and one made with options. */
const parses: readonly (readonly [string, (pattern: string) => unknown])[] = [
  ['parseIRegex', (pattern) => parseIRegex(pattern)],
  ['parseIRegex with a source', (pattern) => parseIRegex(pattern, () => 'Lu')],
  ['iregexParser()', iregexParser().parse],
  [
    'iregexParser with options',
    iregexParser({ minLength: 1, maxLength: 8192, generalCategory: () => 'Nd' }).parse,
  ],
];

describe('a refusal of a pattern that is no I-Regexp', () => {
  const n = SECRET.length;
  /** Each description the parser gives, the secret at the place refused and about it. */
  const refusals: readonly (readonly [description: string, position: number, pattern: string])[] = [
    ['unexpected closing parenthesis', n, `${SECRET})${SECRET}`],
    ['expected a closing parenthesis', 0, `(${SECRET}`],
    ['unexpected character where an atom was expected', n, `${SECRET}]${SECRET}`],
    ['trailing backslash', n, `${SECRET}\\`],
    ['invalid I-Regexp escape', n, `${SECRET}\\${SECRET}`],
    ['invalid I-Regexp escape', n + 1, `[${SECRET}\\${SECRET}]`],
    ['expected an opening brace', n, `${SECRET}\\p${SECRET}`],
    ['expected a closing brace', n, `${SECRET}\\p{${SECRET}`],
    ['invalid I-Regexp Unicode category', n, `${SECRET}\\P{${SECRET}}${SECRET}`],
    ['invalid I-Regexp Unicode category', n + 1, `[${SECRET}\\p{${SECRET.repeat(3)}}]`],
    ['unterminated character class', n, `${SECRET}[${SECRET}`],
    ['empty character class', n, `${SECRET}[]${SECRET}`],
    ['trailing backslash in character class', n + 1, `[${SECRET}\\`],
    ['invalid character inside a character class', n + 1, `[${SECRET}[${SECRET}]`],
    ['character range is out of order', n, `[${SECRET}-0${SECRET}]`],
    ['expected a decimal quantity', n, `${SECRET}{${SECRET}}`],
    ['expected a closing brace', n, `${SECRET}{8642${SECRET}`],
    ['quantifier bounds are out of order', n, `${SECRET}{8642,7531}${SECRET}`],
  ];

  for (const [name, parse] of parses) {
    it.each(refusals)(
      `by ${name}: %s at %i, and nothing of the pattern`,
      (description, at, pattern) => {
        const error = thrown(() => parse(pattern));
        expect(error).toBeInstanceOf(IRegexSyntaxError);
        expect(Object.keys(error).sort()).toEqual(['description', 'name', 'position']);
        const syntax = error as IRegexSyntaxError;
        expect(syntax.description).toBe(description);
        expect(syntax.position).toBe(at);
        expect(syntax.message).toBe(`${description} (at position ${String(at)})`);
        expectNothingOfTheInput(error);
      },
    );
  }
});

describe('a refusal of a pattern past a limit', () => {
  const n = SECRET.length;
  /** Each limit, the secret at the place refused and about it. */
  const refusals: readonly (readonly [limit: string, position: number, pattern: string])[] = [
    ['NESTING', 1000, `${'('.repeat(1001)}${SECRET}`],
    ['QUANTITY', n, `${SECRET}{96385274185}`],
    ['EXPANSION', n + 2, `(${SECRET}){18642}`],
  ];

  for (const [name, parse] of parses) {
    it.each(refusals)(`by ${name}: %s at %i, and nothing of the pattern`, (limit, at, pattern) => {
      const error = thrown(() => parse(pattern));
      expect(error).toBeInstanceOf(IRegexLimitError);
      expect(Object.keys(error).sort()).toEqual([
        'bound',
        'description',
        'limit',
        'name',
        'position',
      ]);
      const passed = error as IRegexLimitError;
      expect(passed.limit).toBe(limit);
      expect(passed.position).toBe(at);
      expect(passed.message).toBe(`${passed.description} (at position ${String(at)})`);
      expectNothingOfTheInput(error);
    });
  }
});

describe('a refusal of a pattern for its length', () => {
  const refusals: readonly (readonly [
    parse: (pattern: string) => unknown,
    pattern: string,
    message: string,
  ])[] = [
    [
      parseIRegex,
      SECRET.repeat(100),
      'pattern is longer than the maximum length of 1024 in code points',
    ],
    [
      iregexParser({ maxLength: 8 }).parse,
      SECRET,
      'pattern is longer than the maximum length of 8 in code points',
    ],
    [
      iregexParser({ minLength: 100 }).parse,
      SECRET,
      'pattern is shorter than the minimum length of 100 in code points',
    ],
    [
      iregexParser({ minLength: 12, maxLength: 12 }).parse,
      SECRET,
      'pattern is shorter than the minimum length of 12 in code points',
    ],
  ];

  it.each(refusals)(
    'states the bound, and nothing of the pattern: %#',
    (parse, pattern, message) => {
      const error = thrown(() => parse(pattern));
      expect(error).toBeInstanceOf(IRegexConstraintError);
      expect(Object.keys(error).sort()).toEqual(['bound', 'constraint', 'description', 'name']);
      expect(error.message).toBe(message);
      expectNothingOfTheInput(error);
    },
  );
});

/**
 * Neither is a refusal of the pattern: the options are the caller's own arguments, and a bad
 * category is the answer of the caller's own source. Each states what the caller gave, and the
 * category's names the code point of the input it was asked about, which the hub's differential
 * harness compares between ports. Neither holds a piece of the input.
 */
describe('an error of the caller', () => {
  it('states the options it refuses, and has no cause', () => {
    const error = thrown(() => iregexParser({ minLength: 9, maxLength: 2 }));
    expect(error).toBeInstanceOf(RangeError);
    expect(error.message).toBe('minLength is 9, above the maxLength of 2');
    expectNothingOfTheInput(error);
  });

  it("states the source's answer and the one code point asked about, and has no cause", () => {
    const regex = parseIRegex(`${SECRET}\\p{L}`, () => 'LC');
    const error = thrown(() => regex.matches(`${SECRET}é`));
    expect(error).toBeInstanceOf(RangeError);
    expect(error.message).toBe(
      "the general category source returned 'LC' for U+00E9, which is not a two-letter general" +
        ' category other than Cs',
    );
    expectNothingOfTheInput(error);
  });
});
