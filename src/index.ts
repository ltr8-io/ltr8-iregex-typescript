/**
 * An implementation of I-Regexp, the interoperable regular expression format of RFC 9485.
 *
 * It names no type of any other library and carries no Unicode data. Its one dependency is
 * `@ltr8/unicode-units`, of the same family, which counts a pattern's code points. A refusal holds
 * nothing of the pattern; a caller that shows a refused pattern quotes it with that library's
 * `quote`.
 *
 * {@link parseIRegex} validates a pattern against the RFC's grammar (`parse.ts`), rejecting
 * anything outside the interoperable subset — `\d`/`\w`/`\s`, character-class subtraction,
 * capture/back-references, lookaround, Unicode blocks, non-greedy quantifiers — as an
 * {@link IRegexSyntaxError}, no separate rejection pass needed, and compiles it (`nfa.ts`).
 * The resulting {@link IRegex} matches in time linear in the input (`pike.ts` — no backtracking,
 * so no ReDoS). What is published is the pattern, the match and the refusal: the syntax tree and
 * the automaton are the library's own.
 *
 * **A pattern is bounded where it is parsed, never where it is matched.** It is at most 1,024 code
 * points long, or up to 8,192 where a parser of {@link iregexParser} says so, and a longer one is
 * refused, as an {@link IRegexConstraintError}, before its grammar is judged. A bounded quantifier
 * repeats its atom when compiled, so `a{0,1000000}` or the nested `(a{1000}){1000}` would compile
 * to an enormous automaton; RFC 9485 allows an implementation to limit such quantifiers, and a
 * pattern whose automaton would pass 200,000 instructions is refused. So is one whose groups nest
 * more than 1,000 deep, and one with a quantifier's count past 2^31 - 1. These three are the
 * library's limits, which no option moves, each refused as an {@link IRegexLimitError}; a caller
 * catches any refusal, of the three kinds, with {@link isIRegexParserError}. Neither parsing nor
 * matching takes more of the call stack for a longer or more deeply nested pattern. Matching costs
 * each character of the input at most one step through each instruction of the automaton, so a
 * caller that takes both patterns and inputs from untrusted sources bounds the length of the input
 * as well.
 *
 * **`\p{...}`/`\P{...}` is judged by a source of general categories**, a function from a code
 * point to its two-letter General_Category. The engine carries no table of its own: where a
 * caller passes no source the host's own Unicode data answers (`hostCategories.ts`), and a caller
 * for whom two hosts must agree passes the table it means. RFC 9485 pins no Unicode version, so a
 * category test can disagree with another conforming implementation judging by a different
 * Unicode release, for a code point reassigned between the two versions.
 */
export {
  IRegexConstraintError,
  IRegexLimitError,
  IRegexSyntaxError,
  isIRegexParserError,
} from './errors.js';
export type { IRegexParserError } from './errors.js';
export type { GeneralCategorySource } from './regexCategory.js';

import { isLongerThanCodePoints, isShorterThanCodePoints } from '@ltr8/unicode-units';
import { IRegexConstraintError } from './errors.js';
import { hostGeneralCategory } from './hostCategories.js';
import { compileNfa } from './nfa.js';
import { parseTree } from './parse.js';
import { matcherOf } from './pike.js';
import type { GeneralCategorySource } from './regexCategory.js';

const DEFAULT_MAX_LENGTH = 1024;
const GREATEST_MAX_LENGTH = 8192;

/**
 * A parsed I-Regexp pattern (RFC 9485), ready to match input. Returned by {@link parseIRegex} and
 * by a parser of {@link iregexParser}; there is no other way to construct one, so `pattern` is
 * always what actually parsed. It holds nothing a match changes, so one may be matched from within
 * another's match.
 */
export interface IRegex {
  /** The source pattern text this was parsed from. */
  readonly pattern: string;
  /**
   * Whether `input` matches this pattern in its entirety (RFC 9485 §3's full-match semantics): the
   * pattern is never searched for within the input. RFC 9485 matches sequences of Unicode scalar
   * values, so an input holding a lone surrogate matches no pattern. Time is linear in the length
   * of the input, at a cost per character the expansion limit bounds.
   *
   * @throws RangeError if the category source answers with a value that is not one of the 29
   *   two-letter general categories a scalar value can have.
   */
  matches(input: string): boolean;
}

/**
 * Parses `pattern` as I-Regexp (RFC 9485 §3) and compiles it, returning an {@link IRegex} ready to
 * match. Every refusal a pattern can meet is met here: an `IRegex` that was returned matches
 * without throwing an {@link IRegexParserError}.
 *
 * `generalCategory` judges `\p{..}` and `\P{..}`; the host's own Unicode data does where it is
 * absent. It lets a caller judge by the Unicode version it means.
 *
 * @throws IRegexConstraintError if `pattern` is longer than 1,024 code points; a parser of
 *   {@link iregexParser} may admit more.
 * @throws IRegexSyntaxError if `pattern` is not valid I-Regexp; `position` is a code-point index
 *   into `pattern`.
 * @throws IRegexLimitError if `pattern` passes the expansion, the nesting or the quantity limit;
 *   `position` is a code-point index into `pattern`.
 */
export function parseIRegex(
  pattern: string,
  generalCategory: GeneralCategorySource = hostGeneralCategory,
): IRegex {
  return iregexParser({ generalCategory }).parse(pattern);
}

/**
 * The options of {@link iregexParser}, each at its default where it is absent. A length is the
 * pattern's in code points: a character beyond U+FFFF counts one, and so does a lone surrogate.
 */
export interface IRegexParserOptions {
  /** The least length of a pattern, an integer of 0 or more; 0, every length, by default. */
  readonly minLength?: number;
  /** The greatest length of a pattern, an integer from 1 to 8,192; 1,024 by default. */
  readonly maxLength?: number;
  /** The source that judges `\p{..}` and `\P{..}`; the host's own Unicode data by default. */
  readonly generalCategory?: GeneralCategorySource;
}

/**
 * A parser made by {@link iregexParser}. It holds nothing a parse changes, and its function needs
 * no `this`, so that it may be passed on by itself.
 */
export interface IRegexParser {
  /**
   * Parses `pattern` as {@link parseIRegex} does, under the options the parser was made with. The
   * length is judged first, before the grammar is.
   *
   * @throws IRegexConstraintError if `pattern` is shorter or longer than the parser admits.
   * @throws IRegexSyntaxError as {@link parseIRegex} does.
   * @throws IRegexLimitError as {@link parseIRegex} does.
   */
  readonly parse: (pattern: string) => IRegex;
}

/**
 * Makes a parser of these options, once, for any number of patterns.
 *
 * @throws RangeError if `minLength` is below 0, `maxLength` is below 1 or above 8,192, `minLength`
 *   is above `maxLength`, set or by default, or either is no integer.
 * @throws TypeError if `minLength` or `maxLength` is not a number.
 */
export function iregexParser({
  minLength = 0,
  maxLength = DEFAULT_MAX_LENGTH,
  generalCategory = hostGeneralCategory,
}: IRegexParserOptions = {}): IRegexParser {
  requireInteger('minLength', minLength);
  requireInteger('maxLength', maxLength);
  if (minLength < 0) {
    throw new RangeError(`minLength is ${String(minLength)}, and is 0 or more`);
  }
  if (maxLength < 1 || maxLength > GREATEST_MAX_LENGTH) {
    throw new RangeError(
      `maxLength is ${String(maxLength)}, and is from 1 to ${String(GREATEST_MAX_LENGTH)}`,
    );
  }
  if (minLength > maxLength) {
    throw new RangeError(
      `minLength is ${String(minLength)}, above the maxLength of ${String(maxLength)}`,
    );
  }
  return {
    parse: (pattern) => {
      if (isShorterThanCodePoints(pattern, minLength)) {
        const description = `pattern is shorter than the minimum length of ${String(minLength)} in code points`;
        throw new IRegexConstraintError('MIN_LENGTH', description, minLength);
      }
      if (isLongerThanCodePoints(pattern, maxLength)) {
        const description = `pattern is longer than the maximum length of ${String(maxLength)} in code points`;
        throw new IRegexConstraintError('MAX_LENGTH', description, maxLength);
      }
      const matches = matcherOf(compileNfa(parseTree(pattern), generalCategory));
      return { pattern, matches };
    },
  };
}

/** Checked at run time, whatever the declaration says: a bound that is NaN admits every pattern. */
function requireInteger(option: string, length: unknown): void {
  if (typeof length !== 'number') {
    throw new TypeError(`${option} is not a number`);
  }
  if (!Number.isInteger(length)) {
    throw new RangeError(`${option} is ${String(length)}, and is an integer`);
  }
}
