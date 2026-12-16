import { codePointLength } from '@ltr8/unicode-units';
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

  /** The figures README.md states, in code points: a supplementary character is one. */
  it('is at most 1,024 by default, and 8,192 at most', () => {
    expect(codePointLength(parseIRegex(smile.repeat(1024)).pattern)).toBe(1024);
    expect(codePointLength(LONGEST.parse(smile.repeat(8192)).pattern)).toBe(8192);
    expect(() => iregexParser({ maxLength: 8193 })).toThrow(RangeError);
  });

  /**
   * Code points, not UTF-8 bytes nor UTF-16 units: each character counts one, whatever its width.
   */
  it.each([
    [`\u00E9\u20AC${smile}`, 3],
    [smile.repeat(3), 3],
    ['a\u{10FFFF}b', 3],
    ['\u0000\u007F\u0080\u07FF\u0800\uFFFD', 6],
  ])('counts %j as %i code points', (pattern, length) => {
    expect(iregexParser({ minLength: length, maxLength: length }).parse(pattern).pattern).toBe(
      pattern,
    );
    expect(thrownBy(() => iregexParser({ maxLength: length - 1 }).parse(pattern))).toHaveProperty(
      'constraint',
      'MAX_LENGTH',
    );
    expect(thrownBy(() => iregexParser({ minLength: length + 1 }).parse(pattern))).toHaveProperty(
      'constraint',
      'MIN_LENGTH',
    );
  });

  it('admits a pattern past the limit in UTF-8 bytes and within it in code points', () => {
    // 1,024 characters of three bytes each are 3,072 bytes; one of two or four is past a limit of 1.
    expect(parseIRegex('\u20AC'.repeat(1024)).pattern).toHaveLength(1024);
    expect(iregexParser({ maxLength: 1 }).parse(smile).pattern).toBe(smile);
    expect(iregexParser({ maxLength: 1 }).parse('\u00E9').pattern).toBe('\u00E9');
  });

  it('refuses a pattern within the least length in UTF-8 bytes and below it in code points', () => {
    for (const pattern of ['\u00E9', '\u20AC', smile]) {
      const error = thrownBy(() => iregexParser({ minLength: 2 }).parse(pattern));
      expect(error).toBeInstanceOf(IRegexConstraintError);
      expect((error as IRegexConstraintError).constraint).toBe('MIN_LENGTH');
      expect((error as IRegexConstraintError).bound).toBe(2);
    }
  });

  it('counts a lone surrogate one, before the grammar refuses it', () => {
    const lone = String.fromCharCode(0xd800);
    // One code point is within a greatest length of 1, so the grammar judges it.
    expect(thrownBy(() => iregexParser({ maxLength: 1 }).parse(lone))).toBeInstanceOf(
      IRegexSyntaxError,
    );
    expect(thrownBy(() => iregexParser({ maxLength: 1 }).parse(`${lone}a`))).toHaveProperty(
      'constraint',
      'MAX_LENGTH',
    );
    expect(thrownBy(() => iregexParser({ minLength: 2 }).parse(lone))).toHaveProperty(
      'constraint',
      'MIN_LENGTH',
    );
  });

  it.each([
    [1024, parseIRegex],
    [1024, iregexParser().parse],
    [1024, (pattern: string) => parseIRegex(pattern, () => 'Lu')],
    [8192, LONGEST.parse],
  ])('is refused past %i, the bound stated and carried', (bound, parse) => {
    const pattern = `${smile.repeat(bound)}a`;
    const error = thrownBy(() => parse(pattern)) as IRegexConstraintError;
    expect(error).toBeInstanceOf(IRegexConstraintError);
    expect(error.constraint).toBe('MAX_LENGTH');
    expect(error.bound).toBe(bound);
    expect(error.description).toBe(
      `pattern is longer than the maximum length of ${String(bound)} in code points`,
    );
    expect(error.message).toBe(error.description);
  });

  /** So that a caller tells a pattern the library declines from text that is no I-Regexp. */
  it('carries the bound of each length constraint, and none where it is given none', () => {
    const short = thrownBy(() => iregexParser({ minLength: 5, maxLength: 9 }).parse('abc'));
    expect(short).toHaveProperty('constraint', 'MIN_LENGTH');
    expect(short).toHaveProperty('bound', 5);
    const long = thrownBy(() => iregexParser({ minLength: 5, maxLength: 9 }).parse('a'.repeat(10)));
    expect(long).toHaveProperty('constraint', 'MAX_LENGTH');
    expect(long).toHaveProperty('bound', 9);
    const none = new IRegexConstraintError('MAX_LENGTH', 'pattern is too long');
    expect('bound' in none).toBe(false);
    expect(Object.keys(none).sort()).toEqual(['constraint', 'description', 'name']);
  });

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
