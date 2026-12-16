import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import {
  IRegexConstraintError,
  IRegexLimitError,
  IRegexSyntaxError,
  iregexParser,
  parseIRegex,
} from '../src/index.js';
import type {
  GeneralCategorySource,
  IRegex,
  IRegexParser,
  IRegexParserOptions,
} from '../src/index.js';

/*
 * The reader of the project's conformance suite: the hub's conformance/cases/ at the commit
 * SUITE_PIN names, which scripts/fetch-suite.sh brings into .suite/. Its contract is that
 * directory's README.md, and nothing else: a case is never adjusted here to fit the library, and
 * a case the library fails is a defect of the library or of the case, either an issue at the hub.
 *
 * Each file is one test, so that a report names a test for each family and not one for each of
 * thousands of cases, and a failing test names every case of its file that failed, with what
 * differed.
 */

const ROOT = join(import.meta.dirname, '..');
const PIN = readFileSync(join(ROOT, 'SUITE_PIN'), 'utf8').trim();
const SUITE = join(ROOT, '.suite');
const CASES = join(SUITE, 'cases');

/** Why `.suite/` cannot be read as the suite SUITE_PIN names, or `undefined` when it can. */
function unfetched(): string | undefined {
  const fetch = 'Run scripts/fetch-suite.sh to fetch it.';
  if (!existsSync(join(SUITE, 'PIN')) || !existsSync(CASES)) {
    return `.suite/ does not hold the conformance suite. ${fetch}`;
  }
  const held = readFileSync(join(SUITE, 'PIN'), 'utf8').trim();
  if (held !== PIN) {
    return `.suite/ holds the conformance suite at ${held}, and SUITE_PIN names ${PIN}. ${fetch}`;
  }
  return undefined;
}

/** Refused as no I-Regexp, or for a limit where the README's list names its description. */
interface Refused {
  readonly kind: 'refused';
  readonly description: string;
  readonly position: number;
  readonly message: string;
}

/** Refused for its length. */
interface Declined {
  readonly kind: 'declined';
  readonly constraint: string;
  readonly description: string;
  readonly message: string;
}

/** The case's options make no parser. */
interface NoParser {
  readonly kind: 'no parser';
}

interface Accepted {
  readonly kind: 'accepted';
  readonly matches: readonly string[];
  readonly rejects: readonly string[];
}

type Verdict = Refused | Declined | NoParser | Accepted;
type Lengths = Pick<IRegexParserOptions, 'minLength' | 'maxLength'>;

interface Case {
  readonly id: string;
  readonly pattern: string;
  readonly shared: boolean;
  /** The lengths the case states, or `undefined` where it is read by the call that takes none. */
  readonly options: Lengths | undefined;
  readonly verdict: Verdict;
}

interface SuiteFile {
  readonly name: string;
  readonly cases: readonly Case[];
  /** What in the file the README does not describe; a file with any is not judged. */
  readonly faults: string[];
}

interface Suite {
  readonly files: readonly SuiteFile[];
  /** Every fault of the suite, each file's included, each naming its file. */
  readonly faults: readonly string[];
}

type Json = Record<string, unknown>;

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A JSON value, or a text, shown on one line of printable ASCII and cut to a readable length. */
function show(value: unknown): string {
  // JSON.stringify answers undefined, whatever its declared type, for a value JSON cannot hold,
  // and throws on a bigint, which is shown as its digits and `n`.
  const json = JSON.stringify(value, (_key, each: unknown) =>
    typeof each === 'bigint' ? `${each.toString()}n` : each,
  );
  const shown = (value === undefined ? 'undefined' : json).replace(
    /[^\x20-\x7e]/g,
    (unit) => `\\u${unit.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}`,
  );
  return shown.length > 100 ? `${shown.slice(0, 100)}...` : shown;
}

function hex(codePoint: number): string {
  return `U+${codePoint.toString(16).toUpperCase().padStart(4, '0')}`;
}

/** Faults for each key of `object` the README does not name, and for each it requires and lacks. */
function keyFaults(
  object: Json,
  where: string,
  required: readonly string[],
  optional: readonly string[] = [],
): string[] {
  const faults: string[] = [];
  for (const key of Object.keys(object)) {
    if (!required.includes(key) && !optional.includes(key)) {
      faults.push(`${where} has the key ${show(key)}, which the README does not name`);
    }
  }
  for (const key of required) {
    if (!Object.hasOwn(object, key)) faults.push(`${where} lacks the key ${show(key)}`);
  }
  return faults;
}

/**
 * The keys that appear twice in one object of `text`, which is valid JSON. `JSON.parse` keeps the
 * last of them silently, so a case could otherwise carry two patterns and be judged by one.
 */
function repeatedKeys(text: string): string[] {
  const repeated: string[] = [];
  // For each open container, the keys an object has shown so far, or null for an array.
  const open: (Set<string> | null)[] = [];
  let atKey = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      let end = i + 1;
      while (text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
      const keys = open.at(-1);
      if (atKey && keys) {
        const key = JSON.parse(text.slice(i, end + 1)) as string;
        if (keys.has(key)) {
          const line = text.slice(0, i).split('\n').length;
          repeated.push(`line ${String(line)} has the key ${show(key)} twice in one object`);
        }
        keys.add(key);
      }
      atKey = false;
      i = end;
    } else if (c === '{') {
      open.push(new Set());
      atKey = true;
    } else if (c === '[') {
      open.push(null);
    } else if (c === '}' || c === ']') {
      open.pop();
    } else if (c === ',') {
      atKey = open.at(-1) instanceof Set;
    }
  }
  return repeated;
}

/** Matches a lone surrogate: with the `u` flag, a well-formed pair is one code point, not two. */
const LONE_SURROGATE = /[\uD800-\uDFFF]/u;

const isSurrogate = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdfff;
const isHigh = (unit: number): boolean => unit >= 0xd800 && unit <= 0xdbff;
const isLow = (unit: number): boolean => unit >= 0xdc00 && unit <= 0xdfff;

/** The text a text value denotes, or `undefined` with a fault where it is no text value. */
function textOf(value: unknown, where: string, faults: string[]): string | undefined {
  if (typeof value === 'string') {
    if (LONE_SURROGATE.test(value)) {
      faults.push(`${where} is a string holding a lone surrogate, which must be an array`);
      return undefined;
    }
    return value;
  }
  if (!Array.isArray(value)) {
    faults.push(`${where} is ${show(value)}, neither a string nor an array of code points`);
    return undefined;
  }
  const units: string[] = [];
  let lone = false;
  for (const [index, codePoint] of value.entries()) {
    if (typeof codePoint !== 'number' || !Number.isInteger(codePoint) || codePoint < 0) {
      faults.push(`${where}[${String(index)}] is ${show(codePoint)}, not a code point`);
      return undefined;
    }
    if (codePoint > 0x10ffff) {
      faults.push(`${where}[${String(index)}] is ${String(codePoint)}, beyond U+10FFFF`);
      return undefined;
    }
    const next: unknown = value[index + 1];
    if (isHigh(codePoint) && typeof next === 'number' && isLow(next)) {
      faults.push(`${where}[${String(index)}] is a high surrogate followed by a low one`);
      return undefined;
    }
    lone ||= isSurrogate(codePoint);
    units.push(String.fromCodePoint(codePoint));
  }
  if (!lone) {
    faults.push(`${where} is an array holding no lone surrogate, which must be a string`);
    return undefined;
  }
  return units.join('');
}

/** The lengths a case's `options` states, or `undefined` with a fault where it is none. */
function lengthsOf(value: unknown, where: string, faults: string[]): Lengths | undefined {
  if (!isObject(value)) {
    faults.push(`${where} is ${show(value)}, not an object`);
    return undefined;
  }
  faults.push(...keyFaults(value, where, [], ['min_length', 'max_length']));
  if (Object.keys(value).length === 0) faults.push(`${where} holds no key`);
  for (const [key, length] of Object.entries(value)) {
    // The bitwise operation gives back a 32-bit integer alone as it was.
    if (typeof length !== 'number' || (length | 0) !== length) {
      faults.push(`${where}.${key} is ${show(length)}, not an integer of 32 bits`);
    }
  }
  const { min_length: minLength, max_length: maxLength } = value;
  return {
    ...(typeof minLength === 'number' ? { minLength } : {}),
    ...(typeof maxLength === 'number' ? { maxLength } : {}),
  };
}

/** One of the three forms of `refused`, told apart by the keys `options` and `constraint`. */
function refusedOf(outcome: Json, where: string, faults: string[]): Verdict | undefined {
  if (Object.hasOwn(outcome, 'options')) {
    faults.push(...keyFaults(outcome, where, ['options']));
    if (outcome.options !== true) {
      faults.push(`${where}.options is ${show(outcome.options)}, not true`);
    }
    return { kind: 'no parser' };
  }
  const reason = Object.hasOwn(outcome, 'constraint') ? 'constraint' : 'position';
  faults.push(...keyFaults(outcome, where, ['description', reason, 'message']));
  const { constraint, description, position, message } = outcome;
  if (typeof description !== 'string' && Object.hasOwn(outcome, 'description')) {
    faults.push(`${where}.description is ${show(description)}, not a string`);
  }
  if (typeof message !== 'string' && Object.hasOwn(outcome, 'message')) {
    faults.push(`${where}.message is ${show(message)}, not a string`);
  }
  if (typeof description !== 'string' || typeof message !== 'string') return undefined;
  if (reason === 'constraint') {
    if (constraint !== 'MIN_LENGTH' && constraint !== 'MAX_LENGTH') {
      faults.push(`${where}.constraint is ${show(constraint)}, neither MIN_LENGTH nor MAX_LENGTH`);
      return undefined;
    }
    return { kind: 'declined', constraint, description, message };
  }
  // A position is a code-point index, so a negative or fractional one is of the wrong kind.
  if (!Number.isSafeInteger(position) && Object.hasOwn(outcome, 'position')) {
    faults.push(`${where}.position is ${show(position)}, not an integer`);
  } else if (typeof position === 'number' && position < 0) {
    faults.push(`${where}.position is ${String(position)}, not an index`);
  }
  return typeof position === 'number'
    ? { kind: 'refused', description, position, message }
    : undefined;
}

const NAME = /^[a-z0-9-]+(\.[a-z0-9-]+)*$/;

function caseOf(value: unknown, where: string, family: string, faults: string[]): Case | undefined {
  if (!isObject(value)) {
    faults.push(`${where} is ${show(value)}, not an object`);
    return undefined;
  }
  const before = faults.length;
  const { id } = value;
  if (typeof id === 'string') {
    where = `${where} (${id})`;
    if (!id.startsWith(`${family}.`) || !NAME.test(id.slice(family.length + 1))) {
      faults.push(`${where} has an id not of the form ${family}.NAME`);
    }
  } else if (Object.hasOwn(value, 'id')) {
    faults.push(`${where} has the id ${show(id)}, not a string`);
  }
  faults.push(
    ...keyFaults(value, where, ['id', 'pattern'], ['categories', 'options', 'refused', 'accepted']),
  );
  const pattern = Object.hasOwn(value, 'pattern')
    ? textOf(value.pattern, `${where}.pattern`, faults)
    : undefined;
  const shared = Object.hasOwn(value, 'categories');
  if (shared && value.categories !== 'shared') {
    faults.push(`${where} has the categories ${show(value.categories)}, not "shared"`);
  }
  const options = Object.hasOwn(value, 'options')
    ? lengthsOf(value.options, `${where}.options`, faults)
    : undefined;
  const refused = Object.hasOwn(value, 'refused');
  const accepted = Object.hasOwn(value, 'accepted');
  if (refused === accepted) {
    faults.push(`${where} holds ${refused ? 'both' : 'neither'} of "refused" and "accepted"`);
    return undefined;
  }
  let verdict: Verdict | undefined;
  if (refused) {
    const outcome = value.refused;
    if (!isObject(outcome)) {
      faults.push(`${where}.refused is ${show(outcome)}, not an object`);
      return undefined;
    }
    verdict = refusedOf(outcome, `${where}.refused`, faults);
    if (verdict?.kind === 'no parser' && !Object.hasOwn(value, 'options')) {
      faults.push(`${where} is refused for its options, and holds none`);
    }
  } else {
    const outcome = value.accepted;
    if (!isObject(outcome)) {
      faults.push(`${where}.accepted is ${show(outcome)}, not an object`);
      return undefined;
    }
    faults.push(...keyFaults(outcome, `${where}.accepted`, ['matches', 'rejects']));
    const texts = (key: 'matches' | 'rejects'): string[] | undefined => {
      const list = outcome[key];
      if (!Object.hasOwn(outcome, key)) return undefined;
      if (!Array.isArray(list)) {
        faults.push(`${where}.accepted.${key} is ${show(list)}, not an array`);
        return undefined;
      }
      const result = list.map((text, index) =>
        textOf(text, `${where}.accepted.${key}[${String(index)}]`, faults),
      );
      return result.every((text) => text !== undefined) ? result : undefined;
    };
    const matches = texts('matches');
    const rejects = texts('rejects');
    if (matches && rejects) verdict = { kind: 'accepted', matches, rejects };
  }
  if (faults.length > before || typeof id !== 'string' || pattern === undefined || !verdict) {
    return undefined;
  }
  return { id, pattern, shared, options, verdict };
}

function fileOf(name: string): SuiteFile {
  const faults: string[] = [];
  const cases: Case[] = [];
  const bytes = readFileSync(join(CASES, name));
  const stray = bytes.findIndex((byte) => byte !== 0x0a && (byte < 0x20 || byte > 0x7e));
  if (stray >= 0) {
    const byte = `0x${(bytes[stray] ?? 0).toString(16).toUpperCase().padStart(2, '0')}`;
    faults.push(`byte ${String(stray)} is ${byte}, neither printable ASCII nor a line feed`);
  }
  const text = bytes.toString('utf8');
  let root: unknown;
  try {
    root = JSON.parse(text);
  } catch (error) {
    faults.push(`is not JSON: ${error instanceof Error ? error.message : String(error)}`);
    return { name, cases, faults };
  }
  faults.push(...repeatedKeys(text));
  if (!isObject(root)) {
    faults.push(`is ${show(root)}, not an object`);
    return { name, cases, faults };
  }
  faults.push(...keyFaults(root, 'the file', ['family', 'about', 'cases']));
  const family = name.slice(0, -'.json'.length);
  if (Object.hasOwn(root, 'family') && root.family !== family) {
    faults.push(`has the family ${show(root.family)}, not ${show(family)}`);
  }
  if (Object.hasOwn(root, 'about') && typeof root.about !== 'string') {
    faults.push(`has the about ${show(root.about)}, not a string`);
  }
  const list = root.cases;
  if (Array.isArray(list)) {
    for (const [index, value] of list.entries()) {
      const found = caseOf(value, `case ${String(index)}`, family, faults);
      if (found) cases.push(found);
    }
  } else if (Object.hasOwn(root, 'cases')) {
    faults.push(`has the cases ${show(list)}, not an array`);
  }
  return { name, cases, faults };
}

function names(): string[] {
  return readdirSync(CASES, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
    .map((entry) => entry.name)
    .sort();
}

/** A fault of the suite, in the file named, as the shared suite reader of the ports gives one. */
interface Fault {
  readonly file: string;
  readonly fault: string;
}

/*
 * `ListedLimit`, `NO_LIMIT` and `suiteLimits` are those of the suite reader the ltr8 TypeScript
 * ports share, `test/hub/suite.ts`, unchanged but for `Fault`, declared above, and the imports this
 * file has. Each of this suite's limits is named by its description, which `refusal` holds.
 */

/** A refusal the hub's README lists as a limit, and the formats whose refusal it is a limit of. */
export interface ListedLimit {
  /** The reason or the constraint, as a case states it. */
  readonly refusal: string;
  readonly reads: readonly string[];
}

/** What the README says in place of the table of limits where the library has none. */
const NO_LIMIT = 'No refusal of this library is a limit.';

/**
 * The limits the README in `directory` lists under `## The limits`, outside the contract, which
 * its `## A limit` lays out: a row of the table headed `Refusal`, `Reads`, `What it holds` and
 * `Bound` for each, or none where the section says {@link NO_LIMIT}. The other table of the
 * section, of each `max_length`'s ceiling, lists no limit. A README with no such section, whose
 * section holds neither or both, or whose table has no row, is the suite's fault.
 */
export function suiteLimits(directory: string): readonly ListedLimit[] | Fault {
  const text = readFileSync(join(directory, 'README.md'), 'utf8');
  const begin = text.indexOf('\n## The limits\n');
  if (begin < 0) return { file: 'README.md', fault: 'has no section The limits' };
  const after = text.slice(begin + 1);
  const end = after.search(/\n(## |<!-- common)/u);
  const lines = (end < 0 ? after : after.slice(0, end)).split('\n');
  const header = lines.findIndex((line) => /^\| *Refusal *\| *Reads *\|/u.test(line));
  const none = lines.includes(NO_LIMIT);
  if (header < 0) {
    return none ? [] : { file: 'README.md', fault: `lists no limit and does not say: ${NO_LIMIT}` };
  }
  if (none) return { file: 'README.md', fault: `lists limits and says: ${NO_LIMIT}` };
  const limits: ListedLimit[] = [];
  for (const line of lines.slice(header + 2)) {
    if (!line.startsWith('|')) break;
    const [refusal, reads] = line
      .split('|')
      .slice(1, 3)
      .map((cell) => cell.trim());
    limits.push({
      refusal: (refusal ?? '').replace(/`/gu, ''),
      reads: (reads ?? '').split(',').map((format) => format.trim().replace(/`/gu, '')),
    });
  }
  return limits.length > 0
    ? limits
    : { file: 'README.md', fault: 'has a table of limits with no row' };
}

/** The README's limits, or the fault that keeps them from being read. */
const LISTED = suiteLimits(CASES);

/** The descriptions the README lists as limits; none where it cannot be read. */
const LIMITED: ReadonlySet<string> = new Set(
  'fault' in LISTED ? [] : LISTED.map(({ refusal }) => refusal),
);

/** This port's limits, each by the description the suite names it by. */
const PORT_LIMITS: ReadonlyMap<string, IRegexLimitError> = new Map(
  (['EXPANSION', 'NESTING', 'QUANTITY'] as const).map((limit) => {
    const error = new IRegexLimitError(limit, 0);
    return [error.description, error];
  }),
);

/** Each limit's figure, as the hub's `docs/surface.md` and the README's The limits state it. */
const BOUNDS: Readonly<Record<IRegexLimitError['limit'], number>> = {
  EXPANSION: 200_000,
  NESTING: 1000,
  QUANTITY: 2 ** 31 - 1,
};

let loaded: Suite | undefined;

/** The whole suite, read once: an id must be unique across every file. */
function suite(): Suite {
  if (loaded) return loaded;
  const files = names().map(fileOf);
  const faults: string[] = [];
  if (files.length === 0) faults.push('.suite/cases/ holds no .json file');
  const seen = new Map<string, string>();
  for (const file of files) {
    for (const { id } of file.cases) {
      const first = seen.get(id);
      if (first === undefined) seen.set(id, file.name);
      else file.faults.push(`the id ${id} appears twice, the first time in ${first}`);
    }
    faults.push(...file.faults.map((fault) => `${file.name}: ${fault}`));
  }
  loaded = { files, faults };
  return loaded;
}

/** The suite's first case of a verdict that `pick` answers yes to. */
function first<K extends Verdict['kind']>(
  kind: K,
  pick: (verdict: Extract<Verdict, { kind: K }>) => boolean = () => true,
): Case & { readonly verdict: Extract<Verdict, { kind: K }> } {
  const is = (verdict: Verdict): verdict is Extract<Verdict, { kind: K }> => verdict.kind === kind;
  for (const file of suite().files) {
    for (const c of file.cases) {
      const { verdict } = c;
      if (is(verdict) && pick(verdict)) return { ...c, verdict };
    }
  }
  throw new Error(`the suite has no case of the verdict ${kind}`);
}

const CATS29 = [
  ...['Lu', 'Ll', 'Lt', 'Lm', 'Lo', 'Mn', 'Mc', 'Me', 'Nd', 'Nl', 'No', 'Pc', 'Pd', 'Ps', 'Pe'],
  ...['Pi', 'Pf', 'Po', 'Zs', 'Zl', 'Zp', 'Sm', 'Sc', 'Sk', 'So', 'Cc', 'Cf', 'Cn', 'Co'],
];

/** Set while a pattern is parsed: the README says the shared source is asked only to match. */
let parsing = false;

/**
 * The suite's shared source. It throws where the README says it is never asked, which fails the
 * case, so that the library cannot pass by asking it a question the README rules out.
 */
const SHARED: GeneralCategorySource = (codePoint) => {
  if (parsing) throw new Error(`the shared source was asked about ${hex(codePoint)} at parse`);
  if (!Number.isInteger(codePoint) || codePoint < 0 || codePoint > 0x10ffff) {
    throw new Error(`the shared source was asked about ${String(codePoint)}`);
  }
  if (isSurrogate(codePoint)) throw new Error(`the shared source was asked about a surrogate`);
  // Below 2^53 a double holds every integer exactly, and 0x10FFFF * 7919 is below 2^34.
  return CATS29[(codePoint * 7919 + Math.floor(codePoint / 13)) % 29] ?? '';
};

function raised(error: unknown): string {
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}

function differences<K extends string>(
  error: Readonly<Record<K, unknown>>,
  expected: Readonly<Record<K, unknown>>,
  keys: readonly K[],
): string[] {
  return keys
    .filter((key) => error[key] !== expected[key])
    .map((key) => `${key} ${show(error[key])}, expected ${show(expected[key])}`);
}

/** What differed between the library and `c`, empty when the case passes. */
function judge(c: Case): string[] {
  const { verdict } = c;
  let parser: IRegexParser | undefined;
  if (c.options) {
    try {
      parser = iregexParser(c.shared ? { ...c.options, generalCategory: SHARED } : c.options);
    } catch (error) {
      const right = error instanceof RangeError && !(error instanceof IRegexConstraintError);
      return right && verdict.kind === 'no parser' ? [] : [`no parser was made: ${raised(error)}`];
    }
  }
  if (verdict.kind === 'no parser') return ['a parser was made of options that make none'];
  let regex: IRegex;
  try {
    parsing = true;
    if (parser) regex = parser.parse(c.pattern);
    else regex = c.shared ? parseIRegex(c.pattern, SHARED) : parseIRegex(c.pattern);
  } catch (error) {
    if (error instanceof IRegexConstraintError && verdict.kind === 'declined') {
      return differences(error, verdict, ['constraint', 'description', 'message']);
    }
    const limited = verdict.kind === 'refused' && LIMITED.has(verdict.description);
    if (error instanceof IRegexLimitError && verdict.kind === 'refused') {
      if (!limited) return [`refused for the limit ${error.limit}, which the README does not list`];
      const limit = PORT_LIMITS.get(verdict.description)?.limit;
      const expected = {
        ...verdict,
        limit,
        bound: limit === undefined ? undefined : BOUNDS[limit],
      };
      return differences(error, expected, ['limit', 'bound', 'description', 'position', 'message']);
    }
    if (error instanceof IRegexSyntaxError && verdict.kind === 'refused') {
      if (limited) {
        return [
          `refused as no I-Regexp, and the README lists ${show(verdict.description)} as a limit`,
        ];
      }
      return differences(error, verdict, ['description', 'position', 'message']);
    }
    return [`parsing raised ${raised(error)}, expected ${verdict.kind}`];
  } finally {
    parsing = false;
  }
  if (verdict.kind !== 'accepted') {
    return [`accepted, expected ${verdict.kind}: ${show(verdict.message)}`];
  }
  const differed: string[] = [];
  for (const [key, expected] of [
    ['matches', true],
    ['rejects', false],
  ] as const) {
    for (const [index, text] of verdict[key].entries()) {
      const where = `${key}[${String(index)}] ${show(text)}`;
      try {
        if (regex.matches(text) !== expected) {
          differed.push(`${where} ${expected ? 'did not match' : 'matched'}`);
        }
      } catch (error) {
        differed.push(`${where} raised ${raised(error)}`);
      }
    }
  }
  return differed;
}

/**
 * The cases of each family, as they are at the commit SUITE_PIN names and no other, so that a case
 * the suite or this reader loses fails a test. They move with the pin.
 */
const EXPECTED: ReadonlyMap<string, number> = new Map([
  ['categories-default.json', 176],
  ['categories-shared.json', 363],
  ['classes.json', 94],
  ['code-points.json', 48],
  ['corpus.json', 13_524],
  ['grammar.json', 154],
  ['lengths.json', 211],
  ['limits.json', 465],
  ['quamina.json', 997],
  ['quantifiers.json', 92],
  ['refusals.json', 485],
]);

/** What judging cases came to. A case is counted as run, and as passed or failed, once judged. */
function judgeAll(cases: readonly Case[]): { run: number; passed: number; failures: string[] } {
  const failures: string[] = [];
  let run = 0;
  let passed = 0;
  for (const c of cases) {
    const differed = judge(c);
    run++;
    if (differed.length === 0) passed++;
    else failures.push(`${c.id}: ${differed.join('; ')}`);
  }
  return { run, passed, failures };
}

const report = { run: 0, passed: 0, failed: 0 };

/**
 * The project's conformance suite, held to the library case by case. A JavaScript string holds a
 * lone surrogate, so the README's rule for skipping the cases written as arrays never applies:
 * every case is run.
 */
describe('the conformance suite', () => {
  const problem = unfetched();

  it('is fetched at the commit SUITE_PIN names', () => {
    if (problem !== undefined) throw new Error(problem);
  });
  if (problem !== undefined) return;

  it('is as its README describes', () => {
    const { faults } = suite();
    if (faults.length > 0) {
      throw new Error(
        `faults where the suite and this reader have diverged: ${String(faults.length)}\n` +
          faults.join('\n'),
      );
    }
  });

  it("maps the README's list of limits onto the port's limit kind", () => {
    if ('fault' in LISTED) throw new Error(`${LISTED.file}: ${LISTED.fault}`);
    expect(LISTED.map(({ refusal }) => refusal).sort()).toEqual([...PORT_LIMITS.keys()].sort());
    for (const { refusal, reads } of LISTED) {
      expect(reads, refusal).toEqual(['pattern']);
      const limit = PORT_LIMITS.get(refusal);
      expect(limit?.bound, refusal).toBe(limit && BOUNDS[limit.limit]);
    }
    // Every limit the README lists refuses some case, so that the mapping is asked of each.
    const described = new Set(
      suite().files.flatMap((file) =>
        file.cases.flatMap(({ verdict }) =>
          verdict.kind === 'refused' ? [verdict.description] : [],
        ),
      ),
    );
    for (const refusal of LIMITED) expect(described.has(refusal), refusal).toBe(true);
  });

  it('holds the files whose cases are counted here', () => {
    expect(names()).toEqual([...EXPECTED.keys()]);
  });

  for (const name of names()) {
    it(`passes every case of ${name}`, { timeout: 120_000 }, () => {
      const file = suite().files.find((each) => each.name === name);
      if (!file) throw new Error(`${name} is gone from .suite/cases/`);
      if (file.faults.length > 0) {
        throw new Error(`${name} is not judged, holding faults:\n${file.faults.join('\n')}`);
      }
      const { run, passed, failures } = judgeAll(file.cases);
      report.run += run;
      report.passed += passed;
      report.failed += failures.length;
      if (failures.length > 0) {
        throw new Error(
          `${String(failures.length)} of the ${String(file.cases.length)} cases of ${name}` +
            ` failed:\n${failures.join('\n')}`,
        );
      }
      expect(run, `cases of ${name} run`).toBe(EXPECTED.get(name));
      expect(passed, `cases of ${name} passed`).toBe(run);
    });
  }

  // A reader that finds no difference passes every case, and no count of them shows it.
  it('fails a case whose answer is planted wrong', () => {
    const accepted = first('accepted', (v) => v.matches.length > 0 && v.rejects.length > 0);
    const refused = first('refused', (v) => !LIMITED.has(v.description));
    const limited = first('refused', (v) => LIMITED.has(v.description));
    const declined = first('declined');
    const noParser = first('no parser');
    for (const c of [accepted, refused, limited, declined, noParser]) {
      expect(judgeAll([c]), c.id).toEqual({ run: 1, passed: 1, failures: [] });
    }
    const [right, syntax, limit, length] = [
      accepted.verdict,
      refused.verdict,
      limited.verdict,
      declined.verdict,
    ];
    const other = length.constraint === 'MIN_LENGTH' ? 'MAX_LENGTH' : 'MIN_LENGTH';
    const planted: readonly (readonly [string, Case, Verdict])[] = [
      [
        'a match said to be a reject',
        accepted,
        { ...right, rejects: [...right.rejects, ...right.matches] },
      ],
      [
        'a reject said to be a match',
        accepted,
        { ...right, matches: [...right.matches, ...right.rejects] },
      ],
      ['an accepted pattern said to be refused', accepted, syntax],
      ['an accepted pattern said to be refused for its length', accepted, length],
      ['a refusal said to be accepted', refused, right],
      ['a description one off', refused, { ...syntax, description: `${syntax.description}.` }],
      ['a position one off', refused, { ...syntax, position: syntax.position + 1 }],
      ['a message one off', refused, { ...syntax, message: `${syntax.message}.` }],
      ['a refusal said to be for its length', refused, length],
      ['a limit said to be accepted', limited, right],
      ["a limit's position one off", limited, { ...limit, position: limit.position + 1 }],
      ["a limit's message one off", limited, { ...limit, message: `${limit.message}.` }],
      ['a limit said to be of the syntax', limited, syntax],
      ['a refusal of the syntax said to be a limit', refused, limit],
      ['a limit said to be for its length', limited, length],
      ['a refusal for its length said to be accepted', declined, right],
      ['a constraint of the other option', declined, { ...length, constraint: other }],
      [
        "a length's description one off",
        declined,
        { ...length, description: `${length.description}.` },
      ],
      ["a length's message one off", declined, { ...length, message: `${length.message}.` }],
      ['a refusal for its length said to be of the syntax', declined, syntax],
      ['options that make a parser, said to make none', declined, { kind: 'no parser' }],
      ['options that make no parser, said to make one', noParser, right],
    ];
    for (const [what, c, verdict] of planted) {
      const { run, passed, failures } = judgeAll([{ ...c, verdict }]);
      expect([run, passed, failures.length], what).toEqual([1, 0, 1]);
    }
  });

  afterAll(() => {
    if (!loaded) return;
    console.log(
      `conformance suite at ${PIN}: ${String(loaded.files.length)} files read,` +
        ` ${String(report.run)} cases run, ${String(report.passed)} passed, 0 skipped,` +
        ` ${String(report.failed)} failed, ${String(loaded.faults.length)} faults`,
    );
  });
});

describe("this file's reader of the suite", () => {
  const directories: string[] = [];
  afterAll(() => {
    for (const directory of directories) rmSync(directory, { recursive: true, force: true });
  });

  /** What `suiteLimits` makes of a README whose section of limits is `section`. */
  function listed(section: string): ReturnType<typeof suiteLimits> {
    const directory = mkdtempSync(join(tmpdir(), 'ltr8-suite-'));
    directories.push(directory);
    writeFileSync(join(directory, 'README.md'), `# Cases\n\n${section}\n## The version\n`);
    return suiteLimits(directory);
  }

  const HEADER = '| Refusal | Reads | What it holds | Bound |\n|---|---|---|---|\n';

  it('finds a fault where the table of limits has no row', () => {
    for (const after of ['', '\nA limit.\n']) {
      expect(listed(`## The limits\n\nA limit.\n\n${HEADER}${after}`)).toEqual({
        file: 'README.md',
        fault: 'has a table of limits with no row',
      });
    }
  });

  it('finds a fault where the README lists limits and says it has none', () => {
    const row = '| `NESTING` | `pattern` | a depth | 1,000 |\n';
    expect(listed(`## The limits\n\n${NO_LIMIT}\n\n${HEADER}${row}`)).toEqual({
      file: 'README.md',
      fault: `lists limits and says: ${NO_LIMIT}`,
    });
  });

  it('shows a bigint, which JSON cannot hold, as its digits and n', () => {
    expect(show(2n ** 64n)).toBe('"18446744073709551616n"');
    expect(show({ bound: 2n ** 64n })).toBe('{"bound":"18446744073709551616n"}');
  });
});
