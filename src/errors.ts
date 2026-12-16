import { MAX_INSTRUCTIONS, MAX_NESTING, MAX_QUANTITY } from './limits.js';

/**
 * Thrown by `parseIRegex` when a pattern is not an I-Regexp: outside the grammar RFC 9485 defines.
 * `IRegex.matches` never throws it. A pattern refused for its length is an
 * {@link IRegexConstraintError}, and one past a limit of the library's an {@link IRegexLimitError};
 * neither is a subclass of this, nor this of either.
 *
 * `message` is {@link description}, then the position, as in
 * `invalid I-Regexp escape (at position 0)`. A refusal holds nothing of the pattern: no
 * character of it, and no value made from it, in its message, its fields or a cause, so that it
 * can be logged whatever the pattern holds. A caller that shows the pattern beside the refusal
 * quotes it itself, with `@ltr8/unicode-units`' `quote`.
 */
export class IRegexSyntaxError extends Error {
  override readonly name = 'IRegexSyntaxError';

  /**
   * Why the pattern was refused, without its position, for a caller that words its own message:
   * the kind of fault, one of a fixed set the conformance suite lists, such as
   * `invalid I-Regexp escape` or `character range is out of order`.
   */
  readonly description: string;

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

  constructor(description: string, position: number) {
    super(`${description} (at position ${String(position)})`);
    // Restores the prototype chain across the ES5 target that `extends Error` otherwise breaks,
    // so `instanceof` holds for this class and for any subclass.
    Object.setPrototypeOf(this, new.target.prototype);
    this.description = description;
    this.position = position;
  }
}

/**
 * Thrown by `parseIRegex`, and by a parser of `iregexParser`, when a pattern is shorter or longer
 * than the parse admits. Such a pattern is not malformed, and may be an I-Regexp: the library
 * declines it before its grammar is judged, so this is no {@link IRegexSyntaxError} and has no
 * position. A caller moves the option to admit it. `IRegex.matches` never throws it.
 *
 * `message` is {@link description} alone, which states the bound, as in `pattern is longer than
 * the maximum length of 1024 in code points`. It holds nothing of the pattern, as no field does,
 * so that it can be logged whatever the pattern holds.
 */
export class IRegexConstraintError extends RangeError {
  override readonly name = 'IRegexConstraintError';

  /**
   * The option that refused the pattern: `minLength`, or `maxLength`, set or by default. A minor
   * version may add a constraint; a caller that matches every constraint keeps a default case.
   */
  readonly constraint: 'MIN_LENGTH' | 'MAX_LENGTH';

  /** Why the pattern was refused, with its bound, for a caller that words its own message. */
  readonly description: string;

  /**
   * The length in code points the pattern was held to: the `minLength` of a `MIN_LENGTH` refusal,
   * the `maxLength` of a `MAX_LENGTH` one, set or by default. Absent for a constraint that holds a
   * pattern to no length.
   */
  declare readonly bound?: number;

  constructor(constraint: 'MIN_LENGTH' | 'MAX_LENGTH', description: string, bound?: number) {
    super(description);
    this.constraint = constraint;
    this.description = description;
    if (bound !== undefined) this.bound = bound;
  }
}

/** Each limit's description, the one the conformance suite states, and its figure. */
const LIMITS = {
  EXPANSION: {
    description: 'pattern expands to too many states to compile',
    bound: MAX_INSTRUCTIONS,
  },
  NESTING: { description: 'groups are nested too deeply', bound: MAX_NESTING },
  QUANTITY: { description: 'quantifier is too large', bound: MAX_QUANTITY },
} as const;

/**
 * Thrown by `parseIRegex`, and by a parser of `iregexParser`, when a pattern passes one of the
 * library's limits, which no option moves: it may be an I-Regexp, and another reader may read it.
 * It is no {@link IRegexSyntaxError}, and no {@link IRegexConstraintError}, and neither is one of
 * it. `IRegex.matches` never throws it.
 *
 * `message` is {@link description}, then the position, as a syntax error's is:
 * `pattern expands to too many states to compile (at position 1)`. It holds nothing of the pattern,
 * as no field does, so that it can be logged whatever the pattern holds.
 */
export class IRegexLimitError extends RangeError {
  override readonly name = 'IRegexLimitError';

  /**
   * The limit the pattern passed: `EXPANSION`, what it expands to, an automaton in which a bounded
   * quantifier repeats its atom; `NESTING`, the groups it holds open at once; or `QUANTITY`, a
   * quantifier's count. A minor version may add a limit; a caller that matches every limit keeps a
   * default case.
   */
  readonly limit: 'EXPANSION' | 'NESTING' | 'QUANTITY';

  /**
   * The figure of the limit the pattern passed: 200,000 instructions for `EXPANSION`, 1,000 groups
   * for `NESTING` and 2,147,483,647, 2^31 - 1, for `QUANTITY`.
   */
  readonly bound: number;

  /**
   * Which limit the pattern passed, without its position, for a caller that words its own message:
   * `pattern expands to too many states to compile`, `groups are nested too deeply` or
   * `quantifier is too large`.
   */
  readonly description: string;

  /**
   * The index, counted in **code points** from 0, of the first code point of the construct at
   * which the pattern passes the limit: the `(` of the group that nests too deep, the quantifier
   * whose count is too large, or the construct whose expansion takes the automaton past its limit.
   */
  readonly position: number;

  constructor(limit: 'EXPANSION' | 'NESTING' | 'QUANTITY', position: number) {
    const { description, bound } = LIMITS[limit];
    super(`${description} (at position ${String(position)})`);
    this.limit = limit;
    this.bound = bound;
    this.description = description;
    this.position = position;
  }
}

/**
 * Any refusal of a pattern by a parse: its text is no I-Regexp, its length is outside what the
 * parse admits, or it passes a limit. `instanceof` tells the three apart. A minor version may add a
 * kind of refusal, so a caller that matches every kind keeps a default case.
 */
export type IRegexParserError = IRegexSyntaxError | IRegexConstraintError | IRegexLimitError;

/**
 * Whether `error` is a refusal of a pattern by a parse, of any kind: an {@link IRegexSyntaxError},
 * an {@link IRegexConstraintError} or an {@link IRegexLimitError}. It stands for catching their
 * base class, which they have none of: the one class they share is `Error`.
 */
export function isIRegexParserError(error: unknown): error is IRegexParserError {
  return (
    error instanceof IRegexSyntaxError ||
    error instanceof IRegexConstraintError ||
    error instanceof IRegexLimitError
  );
}
