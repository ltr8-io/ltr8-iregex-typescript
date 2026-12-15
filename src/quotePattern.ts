import { codePointLength, escape, quote, utf16Index } from '@ltr8/unicode-units';

/** The code points of a pattern a message quotes at most: ltr8-unicode-units' bound. */
const WINDOW = 40;

/** How the quotation writes a backslash: the escape of U+005C. */
const ESCAPED_BACKSLASH = '\\u005C';

/**
 * `pattern` quoted for a message, by the rule of the conformance suite's README (The tools): the
 * quotation of ltr8-unicode-units, in double quotes, each control character, U+2028, U+2029, `"`,
 * lone surrogate and invisible character of its frozen set escaped, and a backslash written as
 * itself but where the next character of the quotation is a `u`, where it stays `\`.
 *
 * Of a pattern longer than 40 code points the quotation holds the 40 from code point
 * `max(0, min(position - 20, length - 40))`, so that the position sits near the middle, with `...`
 * after the opening quote where they do not begin the pattern and before the closing quote where
 * they do not end it. A constraint error, which has no position, quotes from the start: a
 * `position` of 0. The quotation costs at most a pass over the pattern, whatever it holds.
 *
 * RFC 9485 has no `\u` escape, so every escape of a pattern reads as written, as `"\d{4}"`, and
 * every `\u` of a message is the quotation's own: the pattern `A` is quoted `"\u0041"`.
 */
export function quotePattern(pattern: string, position: number): string {
  // A pattern of at most 40 UTF-16 units is of at most 40 code points, and is quoted whole.
  let from = 0;
  if (pattern.length > WINDOW) {
    const length = codePointLength(pattern);
    from = Math.max(0, Math.min(position - WINDOW / 2, length - WINDOW));
  }
  const quoted = plainBackslashes(quote(pattern, from === 0 ? 0 : utf16Index(pattern, from)));
  return from === 0 ? quoted : `"...${quoted.slice(1)}`;
}

/**
 * A piece of a pattern a description quotes between single quotes, written as
 * {@link quotePattern} writes a pattern, the backslash of an escape included, with no quotes and
 * no bound: `\d` is `\d`, and `\u` is `\u`.
 */
export function quotePiece(piece: string): string {
  return plainBackslashes(escape(piece));
}

/**
 * The quotation `text` with each escaped backslash not followed by a `u` written as a backslash.
 * Every backslash of a quotation begins an escape, a backslash of the text being one too, so each
 * `\` found is the escape of a backslash, never the end of another escape.
 */
function plainBackslashes(text: string): string {
  const parts = text.split(ESCAPED_BACKSLASH);
  let out = parts[0] ?? '';
  for (let i = 1; i < parts.length; i++) {
    const after = parts[i] ?? '';
    out += (after.startsWith('u') ? ESCAPED_BACKSLASH : '\\') + after;
  }
  return out;
}
