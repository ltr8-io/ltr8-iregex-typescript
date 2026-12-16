# @ltr8/iregex

`@ltr8/iregex` is a TypeScript implementation of I-Regexp, the interoperable regular expression
format of [RFC 9485](https://www.rfc-editor.org/rfc/rfc9485). It parses a pattern against the RFC's
grammar and tests whether a whole string matches it.

I-Regexp is a deliberately small dialect: literals, `.`, character classes, Unicode general
categories (`\p{Lu}`), grouping, alternation and quantifiers. It has no captures, back-references,
lookaround or anchors, so every pattern is a regular language. That is what lets this library match
in time linear in the input, with no backtracking, at a cost per character that the size of the
compiled pattern bounds (see [Rules a newcomer meets](#rules-a-newcomer-meets)).

It is not JavaScript's `RegExp`, and does not wrap it. `RegExp` accepts a large superset of I-Regexp,
matches some shared constructs differently and backtracks; this library refuses everything outside
the RFC's grammar. It does not search within a string, capture groups or replace text.

It is the TypeScript port of ltr8-iregex, one library in several languages, whose hub is
[ltr8-io/ltr8-iregex](https://github.com/ltr8-io/ltr8-iregex). Every port refuses and matches
alike, by RFC 9485 and the project's conformance suite, and no port is the reference: the RFC is.

## Requirements

- Node 24 or later, or a current browser. The library uses no Node built-in and no DOM API.
- One dependency, `@ltr8/unicode-units`, of the same family, which counts a pattern's code points.
  Nothing outside the family.
- ESM and CommonJS builds, with type declarations for each.

```
npm install @ltr8/iregex
```

## A first look

```ts
import { parseIRegex } from '@ltr8/iregex';

const sku = parseIRegex('[A-Z]{3}-[0-9]{4}');
sku.matches('ABC-1234'); // true
sku.matches('ABC-1234 '); // false: the whole string must match
sku.matches('ref ABC-1234'); // false
```

A pattern outside I-Regexp is refused when it is parsed:

```ts
import { IRegexSyntaxError, parseIRegex } from '@ltr8/iregex';

try {
  parseIRegex('\\d{4}');
} catch (error) {
  if (error instanceof IRegexSyntaxError) {
    error.position; // 0
    error.description; // invalid I-Regexp escape
    error.message; // invalid I-Regexp escape (at position 0)
  }
}
```

A refusal is of one of three kinds, and `isIRegexParserError` answers whether an error is any of
them: an `IRegexSyntaxError`, for text that is no I-Regexp; an `IRegexConstraintError`, for a
pattern whose length an option refuses, which moving the option admits; and an `IRegexLimitError`,
for a pattern past one of the library's limits, which no option moves. A minor version may add a
kind of refusal, so a caller that matches every kind keeps a default case:

```ts
import {
  IRegexConstraintError,
  IRegexLimitError,
  IRegexSyntaxError,
  isIRegexParserError,
  parseIRegex,
} from '@ltr8/iregex';

try {
  parseIRegex(pattern);
} catch (error) {
  if (!isIRegexParserError(error)) throw error;
  if (error instanceof IRegexSyntaxError) {
    // the text must change
  } else if (error instanceof IRegexConstraintError) {
    error.bound; // the minLength or maxLength the pattern was held to
  } else if (error instanceof IRegexLimitError) {
    error.limit; // 'EXPANSION', 'NESTING' or 'QUANTITY'
    error.bound; // 200000, 1000 or 2147483647
  } else {
    // a kind a later minor version adds
  }
}
```

## The public surface

| Task                                 | Export and member                                                       |
| ------------------------------------ | ----------------------------------------------------------------------- |
| Parse a pattern                      | `parseIRegex(pattern)`, throwing an `IRegexParserError`                 |
| Parse, judging `\p{..}` by your data | `parseIRegex(pattern, generalCategory)`                                 |
| Parse with options                   | `iregexParser({ … })`, then `IRegexParser.parse(pattern)`               |
| Test a whole string                  | `IRegex.matches(input)`                                                 |
| Get the source back                  | `IRegex.pattern`                                                        |
| Whether an error is any refusal      | `isIRegexParserError(error)`, and the type `IRegexParserError`          |
| Where and why a pattern was refused  | `IRegexSyntaxError.position`, `description`, `message`                  |
| Why a pattern's length was refused   | `IRegexConstraintError.constraint`, `bound`, `description`, `message`   |
| Which limit a pattern passed, where  | `IRegexLimitError.limit`, `bound`, `position`, `description`, `message` |
| The type of a source of categories   | `GeneralCategorySource`, `(codePoint: number) => string`                |

That is the whole of it, with the type `IRegexParserOptions`: three functions, three error classes
and five types. The syntax tree and the compiled automaton are not exported.

## The length of a pattern

| What is parsed | Greatest length by default | Upper bound |
| -------------- | -------------------------: | ----------: |
| A pattern      |                      1,024 |       8,192 |

The bound is this library's, and not RFC 9485's, which gives a pattern no greatest length. It
protects a program that takes patterns from elsewhere and sets no bound of its own. A length is the
pattern's in code points, whatever the language of the port, so that every port refuses the same
patterns: every character is one, a supplementary character as much as a character of ASCII, and a
lone surrogate is one. A caller who needs longer patterns makes a parser that admits them, once, and
parses any number with it:

```ts
import { iregexParser } from '@ltr8/iregex';

const parser = iregexParser({ maxLength: 4096 });
const skus = parser.parse(longPattern); // up to 4,096 code points
```

- `maxLength` is an integer from 1 to 8,192, and `minLength`, 0 by default, one from 0 to the
  `maxLength`. `iregexParser` throws a `RangeError` for any other number, and a `TypeError` for what
  is no number. `generalCategory` is the [source of categories](#supplying-the-categories).
- **A pattern of a refused length is not malformed**, so its refusal is another error.
  `IRegexConstraintError` names the option that refused it, `'MIN_LENGTH'` or `'MAX_LENGTH'`,
  carries as `bound` the length in code points the pattern was held to, and has no position. A
  minor version may add a constraint; a caller that matches every constraint keeps a default case.
  It extends `RangeError`, and neither it nor `IRegexSyntaxError` extends the other:

  ```ts
  try {
    parseIRegex('a'.repeat(1025));
  } catch (error) {
    if (error instanceof IRegexConstraintError) {
      error.constraint; // 'MAX_LENGTH'
      error.bound; // 1024
      error.description; // pattern is longer than the maximum length of 1024 in code points
    }
  }
  ```

- **The length is judged first**, and then the grammar and the library's three
  [limits](#rules-a-newcomer-meets): on how far a pattern expands, how deeply it nests and how large
  a quantifier's count is. No option raises those.
- **A pattern past 8,192 is not read by this library**, and no value lifts the bound. It takes a
  parser of one's own.
- An input to `matches` has no bound.

## Conformance to RFC 9485

- **The grammar is RFC 9485's**, and every pattern is checked against it, which the RFC calls a
  checking implementation. Everything outside the grammar is a syntax error, never reinterpreted:
  the escapes `\d`, `\w`, `\s` and their complements, `\b`, back-references, `(?:` and lookaround,
  non-greedy quantifiers, character-class subtraction (`[a-z-[aeiou]]`), Unicode blocks
  (`\p{IsGreek}`), the short form `\pL`, and an empty class `[]`.
- **A range or quantifier out of order is refused too.** The grammar alone admits `[z-a]` and
  `a{2,1}`, but the RFC gives a pattern the meaning XML Schema gives its regular expressions, and
  XML Schema makes a range whose start is above its end invalid and defines a quantifier `{n,m}`
  only where `n` is at most `m`.
- **The categories are the Unicode general categories the RFC's grammar lists**, case-sensitive:
  `L`, `M`, `N`, `P`, `Z`, `S`, `C` and their two-letter subcategories, except `Cs`, which the RFC
  does not admit. They are listed under [Unicode general categories](#unicode-general-categories).
- **Matching is whole-string.** The RFC defines one operation, whether a whole string matches a
  pattern, so a pattern is never searched for within the input, and `^` and `$` are ordinary
  literal characters.
- **`.` matches any character except line feed and carriage return.**
- **Matching is by code point**, so `.` matches one supplementary character, not half a surrogate
  pair.
- **An input holding a lone surrogate matches no pattern.** RFC 9485 matches sequences of Unicode
  scalar values, and a JavaScript string may hold an unpaired surrogate, which is none. `matches`
  returns `false` for such a string, whatever the pattern, and throws nothing.
- **The Unicode version is the host's.** RFC 9485 names no Unicode version, and `\p{..}` is
  answered from the host's own Unicode data, so choosing a runtime chooses the Unicode version a
  pattern is judged by, unless the caller supplies a source of categories. The library carries no
  table of its own and reports no version. See
  [The Unicode version moves with the host](#the-unicode-version-moves-with-the-host).

## Unicode general categories

`\p{Name}` matches a character in the category, `\P{Name}` one outside it, and either may stand in
a class. These are the 36 names admitted. A one-letter group covers the subcategories it lists, and
a two-letter name is also what a [category source](#supplying-the-categories) answers. Each
example's category is the same in every Unicode version from 15.0 on.

| Name | Unicode name          | Covers                             | Example |
| ---- | --------------------- | ---------------------------------- | ------- |
| `L`  | Letter                | `Lu` `Ll` `Lt` `Lm` `Lo`           | `A`     |
| `Lu` | Uppercase_Letter      |                                    | `A`     |
| `Ll` | Lowercase_Letter      |                                    | `a`     |
| `Lt` | Titlecase_Letter      |                                    | U+01C5  |
| `Lm` | Modifier_Letter       |                                    | U+02B0  |
| `Lo` | Other_Letter          |                                    | U+05D0  |
| `M`  | Mark                  | `Mn` `Mc` `Me`                     | U+0300  |
| `Mn` | Nonspacing_Mark       |                                    | U+0300  |
| `Mc` | Spacing_Mark          |                                    | U+0903  |
| `Me` | Enclosing_Mark        |                                    | U+20DD  |
| `N`  | Number                | `Nd` `Nl` `No`                     | `0`     |
| `Nd` | Decimal_Number        |                                    | `0`     |
| `Nl` | Letter_Number         |                                    | U+2160  |
| `No` | Other_Number          |                                    | U+00B2  |
| `P`  | Punctuation           | `Pc` `Pd` `Ps` `Pe` `Pi` `Pf` `Po` | `!`     |
| `Pc` | Connector_Punctuation |                                    | `_`     |
| `Pd` | Dash_Punctuation      |                                    | `-`     |
| `Ps` | Open_Punctuation      |                                    | `(`     |
| `Pe` | Close_Punctuation     |                                    | `)`     |
| `Pi` | Initial_Punctuation   |                                    | U+00AB  |
| `Pf` | Final_Punctuation     |                                    | U+00BB  |
| `Po` | Other_Punctuation     |                                    | `!`     |
| `Z`  | Separator             | `Zs` `Zl` `Zp`                     | U+0020  |
| `Zs` | Space_Separator       |                                    | U+0020  |
| `Zl` | Line_Separator        |                                    | U+2028  |
| `Zp` | Paragraph_Separator   |                                    | U+2029  |
| `S`  | Symbol                | `Sm` `Sc` `Sk` `So`                | `+`     |
| `Sm` | Math_Symbol           |                                    | `+`     |
| `Sc` | Currency_Symbol       |                                    | `$`     |
| `Sk` | Modifier_Symbol       |                                    | `^`     |
| `So` | Other_Symbol          |                                    | U+00A9  |
| `C`  | Other                 | `Cc` `Cf` `Cn` `Co`                | U+0007  |
| `Cc` | Control               |                                    | U+0007  |
| `Cf` | Format                |                                    | U+00AD  |
| `Cn` | Unassigned            |                                    | U+FFFF  |
| `Co` | Private_Use           |                                    | U+E000  |

`Cs` (Surrogate) is not admitted: RFC 9485's character ranges leave the surrogates out, and an
input holding a lone one matches nothing (see [Conformance](#conformance-to-rfc-9485)). So `C`
covers `Cc`, `Cf`, `Cn` and `Co`, and no `\p{..}` or `\P{..}` meets a surrogate. Nor is `LC`
(Cased_Letter) admitted. Any other name, a script such as `\p{Greek}` included, is refused, like
the forms listed under [Conformance](#conformance-to-rfc-9485).

## The Unicode version moves with the host

Each JavaScript engine carries one version of the Unicode Character Database, and two builds of
the same Node major can carry different ones (`process.versions.unicode` names it). A later version
assigns code points an earlier one leaves unassigned, and now and then moves an assigned code point
to another category. Every `\p{..}` is answered from that data:

```ts
const upper = parseIRegex('\\p{Lu}');
const unassigned = parseIRegex('\\p{Cn}');

const arkab = String.fromCodePoint(0x16ea0); // BERIA ERFE CAPITAL LETTER ARKAB, assigned in Unicode 17.0
upper.matches(arkab); // Unicode 16.0: false        Unicode 17.0: true
unassigned.matches(arkab); // Unicode 16.0: true         Unicode 17.0: false
```

So a string one deployment refuses, another on a newer runtime accepts, and the reverse for a
pattern that names `Cn` or a negated category. A pattern holding no `\p{..}` or `\P{..}` answers
the same on every host. Where two processes must agree on a pattern that does, give both the same
source.

### Supplying the categories

`parseIRegex(pattern, generalCategory)` takes a function from a code point to its general category,
answered as the two-letter alias the Unicode Character Database gives it: `'Lu'`, `'Nd'`, `'Cn'`
and so on, those [listed with each category](#unicode-general-categories). A caller who must judge
by one Unicode version on every host passes a table of that version. The library still carries
none, and since the vocabulary is Unicode's own, the table's owner and this library need not name
each other's types:

```ts
// Your table, generated from Unicode 16.0's UnicodeData.txt and answering every code point.
declare function unicode16(codePoint: number): string; // 'Lu', 'Nd', 'Cn', ...

const upper16 = parseIRegex('\\p{Lu}', unicode16);
upper16.matches(arkab); // false on every host
```

The function must be pure and total over every Unicode scalar value. It is called only when a
`\p{..}` or `\P{..}`, alone or in a class, is tested against a code point of the input, perhaps
more than once for one code point, and never for a surrogate. An answer that is not one of the 29
two-letter categories a scalar value can have makes `matches` throw a `RangeError` naming the code
point and the answer: `'Cs'`, a one-letter group such as `'L'`, and any other value alike. An error
the function throws propagates from `matches`.

## Rules a newcomer meets

- **Parse once, match many.** `parseIRegex` validates the pattern and compiles it to an automaton
  that every `matches` reuses. An `IRegex` holds nothing a match changes.
- **Errors come only from a parse.** `matches` throws no `IRegexParserError`. `position`, of a
  syntax error or a limit error, is the index, counted in code points from 0, of the first code
  point of the construct refused: the `\` of an escape, the `[` of a class, the `(` of a group, the
  first character of a class range, the quantifier of a piece. A construct cut short by the end of
  the pattern is reported at its start. `description` is the kind of fault alone; `message` adds the
  position.
- **`position` counts code points, not UTF-16 units.** A pattern holding a supplementary character
  before the refusal has a `position` smaller than the index a `string` method would use.
- **A refusal holds nothing of the pattern**, so it can be logged whatever the pattern holds. No
  message, field or cause of any of the three errors holds a character of the pattern or a value
  made from it, such as a quantifier's bounds or a category's name, so a pattern cannot break,
  forge or reorder a line of a log through it. A syntax error's `description` names the kind of
  fault, one of a fixed set that every port gives, and its `message` is the description and the
  position, as a limit error's is. A constraint error's `message` is its description, which states
  the bound. A caller that shows the pattern beside a refusal keeps the pattern it passed and quotes
  it itself, with `quote` of `@ltr8/unicode-units`:

  ```ts
  import { quote } from '@ltr8/unicode-units';

  const pattern = 'ok\n\\d';
  try {
    parseIRegex(pattern);
  } catch (error) {
    if (error instanceof IRegexSyntaxError) {
      error.message; // invalid I-Regexp escape (at position 3)
      `${error.message} in ${quote(pattern)}`; // ... in "ok\u000A\u005Cd"
    }
  }
  ```

- **A pattern past a limit is refused at parse, as an `IRegexLimitError`.** The library has three
  limits, which no option moves: a pattern past one may be an I-Regexp that another reader reads.
  `limit` names which, `bound` is its figure, and `position` is where the pattern passes it.
- **A pattern that expands too far is refused** for the limit `'EXPANSION'`. A bounded quantifier
  is compiled by repeating its atom, and the automaton may hold at most 200,000 instructions, the
  final accepting one included; RFC 9485 allows an implementation to limit bounded quantifiers. A
  character, `.`, a class or a category escape is one instruction, so `a{199999}` is the longest
  run of one character, and `a{200000}`, `a{0,1000000}` and `(a{1000}){1000}` are refused
  ("pattern expands to too many states to compile") at the quantifier whose repetition crosses the
  limit.
- **A quantity above 2,147,483,647 is refused** for the limit `'QUANTITY'` ("quantifier is too
  large"), at its quantifier. A quantifier whose bounds are out of order, `a{2,1}`, is a syntax
  error and no limit.
- **A pattern that nests too deeply is refused** for the limit `'NESTING'`. Groups nest at most
  1,000 deep; a deeper pattern is refused ("groups are nested too deeply") at the `(` that passes
  the limit. Neither `parseIRegex` nor `matches` takes more of the call stack for a longer or more
  deeply nested pattern.
- **Matching is linear in the input, at a cost per character the expansion limit bounds.** There is
  no backtracking, so no pattern makes matching worse than linear, but each character of the input
  may take a step through every instruction of the automaton, up to 200,000 of them: measured on
  Node 24, `(a?){99999}` took 0.85 seconds per 1,000 characters of input, a figure that depends on
  the machine and is only indicative. A caller that takes both patterns and inputs from untrusted
  sources bounds the length of the input as well.
- **A match of a typical pattern allocates no array.** A pattern that compiles to at most 31
  character tests, which covers the usual field pattern, is matched with its state held in one
  number, and one of up to 255, in an automaton of at most 1,024 instructions, with one small
  array. A larger pattern allocates 16 bytes for each instruction of its automaton on every call,
  whatever the input, so at most 3.2 MB, which is garbage as soon as the call returns.
- **The host's categories are remembered.** Where no source is passed, the library asks the host
  about each code point once and keeps the answer, a byte for each code point of each block of 256
  an input has reached, for the life of the module.
- **A lone surrogate in the input matches nothing**, and one in a pattern is refused: RFC 9485's
  grammar admits only scalar values.

## Building

```
npm ci
npm run typecheck
npm run lint
npm run format:check
scripts/fetch-suite.sh   # the project's conformance suite, into .suite/
npm test
npm run build            # tsup: ESM, CommonJS and declarations into dist/
npm run check:package    # publint and are-the-types-wrong over the packed archive
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

## Issues and contributions

This library is the TypeScript port of the ltr8-iregex project, whose hub is
[ltr8-io/ltr8-iregex](https://github.com/ltr8-io/ltr8-iregex). Every port refuses and matches
alike. The ports agree on `MAJOR.MINOR`, and the patch is each port's own: every port at one
`MAJOR.MINOR` has the same surface and the same behaviour. The hub keeps the project's
conformance suite, and this library's tests run every case of it at the hub commit its file
`SUITE_PIN` names. The project's documentation is published at https://ltr8.io.

A problem with this library is reported at the hub's
[issues](https://github.com/ltr8-io/ltr8-iregex/issues). Pull requests are not accepted here: the
ports must stay in conformance, so a change is made by the project across every port at once, from
an issue at the hub, which a pull request to one port cannot do. The hub's
[CONTRIBUTING.md](https://github.com/ltr8-io/ltr8-iregex/blob/main/CONTRIBUTING.md) gives the
policy in full.

## Origin

`@ltr8/iregex` was written for [TSON](https://tson.io) (Typed Schema Object Notation), whose
schemas constrain text with I-Regexp patterns. It was developed inside TSON's TypeScript
implementation, [litterat/ltr8-io-tson-typescript](https://github.com/litterat/ltr8-io-tson-typescript),
and moved here with its history because it knows nothing of TSON and is useful without it.

## Licence

Copyright (c) 2026, [Litterat Pty Ltd](https://litterat.io).

Apache License 2.0; see [LICENSE](LICENSE).

The grammar is [RFC 9485](https://www.rfc-editor.org/rfc/rfc9485)'s, and the comments of
`src/parse.ts` quote ABNF productions from its section 3. Those productions carry the RFC's own
terms:

> Copyright (c) 2023 IETF Trust and the persons identified as authors of the code. All rights
> reserved.
>
> Redistribution and use in source and binary forms, with or without modification, is permitted
> pursuant to, and subject to the license terms contained in, the Revised BSD License set forth in
> Section 4.c of the IETF Trust's Legal Provisions Relating to IETF Documents
> (https://trustee.ietf.org/license-info).

[NOTICE](NOTICE) holds that notice, and the published package carries it and the licence.
