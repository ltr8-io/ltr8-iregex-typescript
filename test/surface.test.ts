import { describe, expect, it } from 'vitest';
import * as library from '../src/index.js';

/**
 * What the library publishes: a pattern, whether an input matches it, a parser with options, the
 * refusal of a pattern that is not I-Regexp, and that of one for its length. The syntax tree, the
 * automaton and the vocabulary of general categories are its own, so that none of them is a promise
 * to a caller.
 */
describe('the surface of the library', () => {
  it('is parseIRegex, the parser with options and their errors', () => {
    expect(Object.keys(library).sort()).toEqual([
      'IRegexConstraintError',
      'IRegexSyntaxError',
      'iregexParser',
      'parseIRegex',
    ]);
  });

  it('gives a parser its parse alone', () => {
    expect(Object.keys(library.iregexParser())).toEqual(['parse']);
  });

  it('gives a parsed pattern its text and its match alone', () => {
    const regex = library.parseIRegex('[a-z]+(\\p{Nd})?');
    expect(Object.keys(regex).sort()).toEqual(['matches', 'pattern']);
    expect(regex.pattern).toBe('[a-z]+(\\p{Nd})?');
    expect(regex.matches('abc1')).toBe(true);
    expect(regex.matches('abc12')).toBe(false);
  });

  it('names its error for a stack trace', () => {
    let caught: unknown;
    try {
      library.parseIRegex('(');
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(library.IRegexSyntaxError);
    expect(caught).toBeInstanceOf(Error);
    expect((caught as Error).name).toBe('IRegexSyntaxError');
  });
});
