# Changelog

What each version of `@ltr8/iregex` changed. The versions are the project's, the same in every port.

## Unreleased

What breaks:

- **A refusal holds nothing of the pattern**, so that it can be logged whatever the pattern
  holds: no character of it, and no value made from it, such as a quantifier's bounds or a
  category's name, in a message, a field or a cause. The project's suite states this for every port
  ([#31](https://github.com/ltr8-io/ltr8-iregex/issues/31)).
  - Removed: `IRegexSyntaxError.pattern`, and the pattern from its constructor, which is
    `new IRegexSyntaxError(description, position)`. A caller that shows the pattern beside a
    refusal keeps the pattern it passed and quotes it itself, with `quote` of
    `@ltr8/unicode-units`.
  - Changed: a syntax error's `message` is its `description` and its position alone, as in
    `invalid I-Regexp escape (at position 0)`, where 1.0.0 gives
    `'\d' is not a valid I-Regexp escape (at position 0 in "\d{4}")`. A caller that reads a
    message or a description as text reads the new form.
  - Changed: a `description` names the kind of fault and is one of a fixed set:
    `unexpected closing parenthesis`, `expected a closing parenthesis`,
    `groups are nested too deeply`, `unexpected character where an atom was expected`,
    `trailing backslash`, `invalid I-Regexp escape`, `expected an opening brace`,
    `expected a closing brace`, `invalid I-Regexp Unicode category`,
    `unterminated character class`, `empty character class`,
    `trailing backslash in character class`, `invalid character inside a character class`,
    `character range is out of order`, `expected a decimal quantity`, `quantifier is too large`,
    `quantifier bounds are out of order` and `pattern expands to too many states to compile`.
    Where 1.0.0 quotes a piece of the pattern, it names none: `unexpected ')'` is
    `unexpected closing parenthesis`, `expected '}'` is `expected a closing brace`,
    `character range 'z-a' is out of order` is `character range is out of order`, and
    `quantifier {2,1} is out of order` is `quantifier bounds are out of order`.
- **A pattern longer than 1,024 code points is refused**, and 1.0.0 reads it. A parser made with a
  higher limit reads it, up to 8,192: `iregexParser({ maxLength: 8192 }).parse(pattern)`. The
  refusal is the new `IRegexConstraintError`, a `RangeError` that is no `IRegexSyntaxError`. Its
  `message` is its `description`, which states the limit, as in
  `pattern is longer than the maximum length of 1024 in code points`, and it holds nothing of the
  pattern. A pattern longer than 8,192 is not read
  ([#18](https://github.com/ltr8-io/ltr8-iregex/issues/18)).
- **The `RangeError` for a category source's answer quotes the answer by ltr8-unicode-units'
  quotation**, in double quotes, where 1.0.0 uses single quotes. The answer is the caller's own
  source's, and is no part of the pattern or the input; the message names the code point the
  source was asked about, as 1.0.0 does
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
  pattern's code points ([#31](https://github.com/ltr8-io/ltr8-iregex/issues/31)).
- Fixed: the package's `bugs` link, which `npm bugs` opens, is the project's issues. It was this
  repository's, which takes none ([#5](https://github.com/ltr8-io/ltr8-iregex/issues/5)).

## 1.0.0 - 2026-12-08

The first release. It parses a pattern of I-Regexp, RFC 9485, and tests whether a whole string
matches it, in linear time.
