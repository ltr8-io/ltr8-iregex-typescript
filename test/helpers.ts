import { IRegexLimitError, IRegexSyntaxError } from '../src/errors.js';
import { hostGeneralCategory } from '../src/hostCategories.js';
import { iregexParser, parseIRegex } from '../src/index.js';
import { compileNfa } from '../src/nfa.js';
import { parseTree } from '../src/parse.js';
import { matcherOf } from '../src/pike.js';

/** The parser of the longest patterns a caller can have read. */
export const LONGEST = iregexParser({ maxLength: 8192 });

/**
 * The match of `pattern` whatever its length, for a test that needs a pattern longer than any
 * parser admits.
 */
export function matcherOfAny(pattern: string): (input: string) => boolean {
  return matcherOf(compileNfa(parseTree(pattern), hostGeneralCategory));
}

/** The syntax error `read` makes of `pattern`; fails where it makes none. */
export function refusal(
  pattern: string,
  read: (pattern: string) => unknown = parseIRegex,
): IRegexSyntaxError {
  try {
    read(pattern);
  } catch (error) {
    if (error instanceof IRegexSyntaxError) return error;
    throw error;
  }
  throw new Error(`expected '${pattern.slice(0, 80)}' to be refused`);
}

/** The limit error `read` makes of `pattern`; fails where it makes none. */
export function limitRefusal(
  pattern: string,
  read: (pattern: string) => unknown = parseIRegex,
): IRegexLimitError {
  try {
    read(pattern);
  } catch (error) {
    if (error instanceof IRegexLimitError) return error;
    throw error;
  }
  throw new Error(`expected '${pattern.slice(0, 80)}' to be refused for a limit`);
}

/**
 * A deterministic source of pseudo-random numbers (mulberry32), so that a test over random
 * patterns generates the same ones on every run and every host.
 */
export interface Random {
  /** An integer in `[0, bound)`. */
  nextInt(bound: number): number;
  nextBoolean(): boolean;
}

export function random(seed: number): Random {
  let state = seed >>> 0;
  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  }
  return {
    nextInt: (bound) => Math.floor(next() * bound),
    nextBoolean: () => next() < 0.5,
  };
}

/**
 * Runs `task` with a fraction of the call stack left, so that a test of stack depth fails
 * here with a `RangeError` rather than passing on whatever stack the test runner gives.
 *
 * A JavaScript host offers no thread of a chosen stack size to code a test runner has
 * transformed, so the stack is used up instead: one function recurses until the host refuses,
 * which measures the stack in frames of that function, and then recurses most of that depth
 * again before running the task. The frames of the second descent are not the size of the
 * first's, the host compiling the function between the two, so the share left is approximate (a
 * quarter to a half, measured on Node 24), and a descent that itself overflows before the task
 * starts is retried shallower rather than reported as the task's.
 */
export function onASmallStack(task: () => void): void {
  const reached = { depth: 0 };
  try {
    descend(Number.POSITIVE_INFINITY, () => undefined, reached);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
  }
  for (const share of [0.85, 0.7, 0.55]) {
    const started = { value: false };
    try {
      descend(
        Math.floor(reached.depth * share),
        () => {
          started.value = true;
          task();
        },
        { depth: 0 },
      );
      return;
    } catch (error) {
      if (started.value || !(error instanceof RangeError)) throw error;
    }
  }
  throw new Error('the stack could not be used up without overflowing it');
}

function descend(remaining: number, task: () => void, reached: { depth: number }): void {
  reached.depth++;
  if (remaining <= 0) {
    task();
    return;
  }
  descend(remaining - 1, task, reached);
}
