/*
 * The library's three limits, which no option moves: a pattern past one may be an I-Regexp that
 * another reader reads. Each is the `bound` of the `IRegexLimitError` that refuses it and the
 * figure the parser or the compiler judges by, so that the two cannot differ.
 */

/** The instructions a pattern may expand to, the final accepting one included. */
export const MAX_INSTRUCTIONS = 200_000;

/** The groups a pattern may hold open at once. */
export const MAX_NESTING = 1000;

/**
 * A quantifier's count, either of its two: 2^31 - 1, the project's in every port. Sizes computed
 * from a count stay exact in a double below it: the largest, 2^31 times the expansion limit, is
 * under 2^53.
 */
export const MAX_QUANTITY = 0x7fffffff;
