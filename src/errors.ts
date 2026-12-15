import { quotePattern } from './quotePattern.js';

/**
 * Thrown by `parseIRegex` when a pattern is not an I-Regexp: outside the grammar RFC 9485 defines,
 * or within it and compiling to more than the expansion limit allows or nesting groups deeper
 * than the nesting limit. `IRegex.matches` never throws it, and a pattern refused for its length is
 * an {@link IRegexConstraintError}.
 *
 * `message` is {@link description}, then the position and the pattern, as in
 * `'\d' is not a valid I-Regexp escape (at position 0 in "\d{4}")`. It can be logged whatever the
 * pattern: the pattern is quoted by ltr8-unicode-units' quotation, each control, separator, lone
 * surrogate, `"` and invisible character escaped by its frozen set, and a backslash written as
 * itself but before a `u`, where it is `\u005C` ({@link quotePattern}). A pattern longer than 40
 * code points is quoted as the 40 about the position refused, each end cut off marked `...`
 * inside the quotes. The message holds nothing of the pattern beyond that quotation and the pieces
 * {@link description} quotes. It is for reading; {@link pattern} is the pattern exactly as passed.
 */
export class IRegexSyntaxError extends Error {
  override readonly name = 'IRegexSyntaxError';

  /**
   * Why the pattern was refused, without its position or the pattern, for a caller that words its
   * own message. A piece of the pattern it quotes between single quotes is written as the message
   * writes the pattern, the backslash of an escape included: `'\d'`, but `'\u005Cu'`.
   */
  readonly description: string;

  /** The pattern refused, exactly as passed. */
  readonly pattern: string;

  /**
   * The index, counted in **code points** from 0, of the first code point of the construct
   * refused: the `\` of an escape, the `[` of a class, the `(` of a group, the first character of
   * a class range, the quantifier of a piece, or the character the grammar admits nowhere. A
   * construct cut short by the end of the pattern is reported at its start, never at the end.
   *
   * Code points, not UTF-16 units: a pattern containing an astral character would otherwise
   * report a position that does not correspond to any character a reader can count to.
   */
  readonly position: number;

  constructor(description: string, pattern: string, position: number) {
    super(`${description} (at position ${String(position)} in ${quotePattern(pattern, position)})`);
    // Restores the prototype chain across the ES5 target that `extends Error` otherwise breaks,
    // so `instanceof` holds for this class and for any subclass.
    Object.setPrototypeOf(this, new.target.prototype);
    this.description = description;
    this.pattern = pattern;
    this.position = position;
  }
}

/**
 * Thrown by `parseIRegex`, and by a parser of `iregexParser`, when a pattern is shorter or longer
 * than the parse admits. Such a pattern is not malformed, and may be an I-Regexp: the library
 * declines it before its grammar is judged, so this is no {@link IRegexSyntaxError} and has no
 * position. `IRegex.matches` never throws it.
 *
 * `message` is {@link description}, then the pattern, as in `pattern is shorter than the minimum
 * length of 3 in code points (in "ab")`. It can be logged whatever the pattern: the pattern is
 * quoted as an {@link IRegexSyntaxError} quotes one, but from its start: its first 40 code points
 * and `...` where more follow. The message holds nothing of it beyond the quotation, and is for
 * reading; {@link pattern} is the pattern exactly as passed.
 */
export class IRegexConstraintError extends RangeError {
  override readonly name = 'IRegexConstraintError';

  /**
   * The option that refused the pattern: `minLength`, or `maxLength`, set or by default. A minor
   * version may add a constraint; a caller that matches every constraint keeps a default case.
   */
  readonly constraint: 'MIN_LENGTH' | 'MAX_LENGTH';

  /** Why the pattern was refused, without the pattern, for a caller that words its own message. */
  readonly description: string;

  /** The pattern refused, exactly as passed. */
  readonly pattern: string;

  constructor(constraint: 'MIN_LENGTH' | 'MAX_LENGTH', description: string, pattern: string) {
    super(`${description} (in ${quotePattern(pattern, 0)})`);
    this.constraint = constraint;
    this.description = description;
    this.pattern = pattern;
  }
}
