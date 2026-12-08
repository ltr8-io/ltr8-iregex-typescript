import { describe, expect, it } from 'vitest';
import * as library from '../src/index.js';

/**
 * What the library publishes: a pattern, whether an input matches it, and the refusal of a
 * pattern that is not I-Regexp. The syntax tree, the automaton and the vocabulary of general
 * categories are its own, so that none of them is a promise to a caller.
 */
describe('the surface of the library', () => {
  it('is parseIRegex and its error', () => {
    expect(Object.keys(library).sort()).toEqual(['IRegexSyntaxError', 'parseIRegex']);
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
