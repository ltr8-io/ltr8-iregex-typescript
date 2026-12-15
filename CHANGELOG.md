# Changelog

What each version of `@ltr8/iregex` changed. The versions are the project's, the same in every port.

## Unreleased

What breaks:

- **A pattern longer than 1,024 code points is refused**, and 1.0.0 reads it. A parser made with a
  higher limit reads it, up to 8,192: `iregexParser({ maxLength: 8192 }).parse(pattern)`. The
  refusal is the new `IRegexConstraintError`, a `RangeError` that is no `IRegexSyntaxError`. A
  pattern longer than 8,192 is not read ([#18](https://github.com/ltr8-io/ltr8-iregex/issues/18)).
- **A refusal's message quotes the pattern by ltr8-unicode-units' quotation**, the one every ltr8
  library gives, with one change for a backslash. A syntax error quotes 40 code points about the
  position, from `max(0, min(position - 20, length - 40))`, where 1.0.0 shows 64, and a cut end is
  marked `...` inside the quotes. A constraint error quotes the first 40. The quotation escapes `"`
  and every invisible character of a frozen set, the Hangul fillers, the zero width joiner and the
  format characters among them, beside the controls, separators, bidirectional controls and lone
  surrogates 1.0.0 escapes; one beyond U+FFFF is written `\u{XXXXX}`. A backslash is written as
  itself, as in 1.0.0, but as `\u005C` before a `u`, so the message of `\u0041` ends
  `in "\u005Cu0041")`. A piece of the pattern a `description` quotes is written by the same rule,
  so a `description` quoting `"`, such a character or a backslash before a `u` changes too:
  `'\u005Cu' is not a valid I-Regexp escape`. The `RangeError` for a category source's answer
  quotes the answer by ltr8-unicode-units' quotation, in double quotes
  ([#31](https://github.com/ltr8-io/ltr8-iregex/issues/31)).

What else changes:

- Added: `iregexParser` makes a parser with a least and a greatest length of a pattern, `minLength`
  and `maxLength`, and a source of categories
  ([#18](https://github.com/ltr8-io/ltr8-iregex/issues/18)).
- Changed: a length counts code points, a character beyond U+FFFF one and a lone surrogate one,
  with the figures unchanged; 1.0.1-rc.0 counts the bytes of UTF-8. Against it, a `minLength` may
  refuse more, and no pattern it admits is refused by a `maxLength`. A refusal for a length says
  `in code points` where 1.0.1-rc.0 says `in UTF-8 bytes`. A pattern is a string, so no octets are
  counted ([#31](https://github.com/ltr8-io/ltr8-iregex/issues/31)).
- Changed: the library depends on `@ltr8/unicode-units`, of the same family, which counts a
  pattern's code points and quotes a refused one
  ([#31](https://github.com/ltr8-io/ltr8-iregex/issues/31)).
- Fixed: the package's `bugs` link, which `npm bugs` opens, is the project's issues. It was this
  repository's, which takes none ([#5](https://github.com/ltr8-io/ltr8-iregex/issues/5)).

## 1.0.0 - 2026-12-08

The first release. It parses a pattern of I-Regexp, RFC 9485, and tests whether a whole string
matches it, in linear time.
