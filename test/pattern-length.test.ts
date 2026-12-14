import { describe, expect, it } from 'vitest';
import {
  IRegexConstraintError,
  IRegexSyntaxError,
  type IRegexParserOptions,
  iregexParser,
  parseIRegex,
} from '../src/index.js';
import { LONGEST } from './helpers.js';

function thrownBy(task: () => unknown): unknown {
  try {
    task();
  } catch (error) {
    return error;
  }
  throw new Error('expected an error');
}

/**
 * The least and the greatest length of a pattern, in what the conformance suite's `lengths` family
 * leaves to the port: the figures, the refusals' classes, and the options a
 * caller gets wrong.
 */
describe('the length of an I-Regexp pattern', () => {
  const smile = '\u{1F600}';

  /** The figures README.md states, in bytes of UTF-8: a supplementary character is four. */
  it('is at most 1,024 by default, and 8,192 at most', () => {
    expect(Buffer.byteLength(parseIRegex(smile.repeat(256)).pattern)).toBe(1024);
    expect(Buffer.byteLength(LONGEST.parse(smile.repeat(2048)).pattern)).toBe(8192);
    expect(() => iregexParser({ maxLength: 8193 })).toThrow(RangeError);
  });

  it.each([
    [1024, parseIRegex],
    [1024, iregexParser().parse],
    [1024, (pattern: string) => parseIRegex(pattern, () => 'Lu')],
    [8192, LONGEST.parse],
  ])('is refused past %i, the pattern shown from its start', (limit, parse) => {
    const pattern = `${smile.repeat(limit / 4)}a`;
    const error = thrownBy(() => parse(pattern)) as IRegexConstraintError;
    expect(error).toBeInstanceOf(IRegexConstraintError);
    expect(error.constraint).toBe('MAX_LENGTH');
    expect(error.description).toBe(
      `pattern is longer than the maximum length of ${String(limit)} in UTF-8 bytes`,
    );
    expect(error.message).toBe(`${error.description} (in "${smile.repeat(64)}...")`);
    expect(error.pattern).toBe(pattern);
  });

  /** So that a caller tells a pattern the library declines from text that is no I-Regexp. */
  it('is refused by an error beside the syntax error, which has no position', () => {
    const error = thrownBy(() => iregexParser({ minLength: 2 }).parse(')'));
    expect(error).toBeInstanceOf(IRegexConstraintError);
    expect(error).toBeInstanceOf(RangeError);
    expect(error).not.toBeInstanceOf(IRegexSyntaxError);
    expect((error as Error).name).toBe('IRegexConstraintError');
    expect('position' in (error as Error)).toBe(false);

    const syntax = thrownBy(() => parseIRegex(')'));
    expect(syntax).toBeInstanceOf(IRegexSyntaxError);
    expect(syntax).not.toBeInstanceOf(IRegexConstraintError);
  });

  it.each([
    [{ minLength: -1 }, 'minLength is -1, and is 0 or more'],
    [{ maxLength: 0 }, 'maxLength is 0, and is from 1 to 8192'],
    [{ maxLength: 8193 }, 'maxLength is 8193, and is from 1 to 8192'],
    [{ minLength: 1025 }, 'minLength is 1025, above the maxLength of 1024'],
    [{ minLength: 0.5 }, 'minLength is 0.5, and is an integer'],
    [{ maxLength: Number.NaN }, 'maxLength is NaN, and is an integer'],
    [{ maxLength: Number.POSITIVE_INFINITY }, 'maxLength is Infinity, and is an integer'],
  ])('has no parser of the options %j', (options, message) => {
    const error = thrownBy(() => iregexParser(options));
    expect(error).toBeInstanceOf(RangeError);
    expect(error).not.toBeInstanceOf(IRegexConstraintError);
    expect((error as Error).message).toBe(message);
  });

  it.each([{ minLength: '1' }, { maxLength: null }, { maxLength: 2048n }])(
    'has no parser of a length that is no number',
    (options) => {
      expect(() => iregexParser(options as unknown as IRegexParserOptions)).toThrow(TypeError);
    },
  );

  it('is judged by the options as they were when the parser was made', () => {
    const options = { minLength: 2, maxLength: 3 };
    const { parse } = iregexParser(options);
    options.maxLength = 8192;
    expect(parse('\\.').matches('.')).toBe(true);
    expect(() => parse('a')).toThrow(IRegexConstraintError);
    expect(() => parse('abcd')).toThrow(IRegexConstraintError);
  });

  it('is beside a source of categories in the options', () => {
    const { parse } = iregexParser({ generalCategory: () => 'Ll' });
    expect(parse('\\p{Ll}').matches('A')).toBe(true);
    expect(parseIRegex('\\p{Ll}').matches('A')).toBe(false);
  });
});
