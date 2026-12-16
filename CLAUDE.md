# @ltr8/iregex — RFC 9485 I-Regexp

A TypeScript library: `src/parse.ts` reads a pattern into a tree, `src/nfa.ts` compiles the tree,
and `src/pike.ts` matches whole strings against the result without backtracking. Never delegate to
the host's `RegExp`: it is a laxer superset and not ReDoS-safe. The one use of it is
`src/hostCategories.ts`, which asks the host for a code point's General_Category through a
`\p{gc=..}` escape, there being no other way to ask.

Its runtime dependencies are of the ltr8 family alone: it may depend on another ltr8 library, and on
nothing outside the family. It has one, `@ltr8/unicode-units`, which counts a pattern's code
points, and `scripts/smoke.sh` checks that the archive installs nothing but itself and that.

`README.md` is the account a consumer reads.

This repository is the TypeScript port of the ltr8-iregex project, one library in several
languages, managed from its hub, `../ltr8-iregex`
([ltr8-io/ltr8-iregex](https://github.com/ltr8-io/ltr8-iregex)), whose `CLAUDE.md` describes the
flow across repositories. The hub holds what every port shares:

- the issues, for every port: this repository takes none and keeps no list of outstanding work;
- `conformance/` — the conformance suite, whose cases (`conformance/cases/`)
  `scripts/fetch-suite.sh` brings here at the commit `SUITE_PIN` names, and the differential
  harness that compares the ports' answers;
- `docs/differences.md` — the differences between ports that are deliberate;
- `docs/surface.md` — each public name in each language;
- `docs/adding-a-port.md` — how a port is added;
- `docs/releasing.md` — the rules every release keeps.

Three rules are the project's:

- **No port is the reference; RFC 9485 is.** Every port refuses the same patterns at the same
  position with the same description and message, and matches the same strings. Two ports that
  differ are settled by reading the RFC, the reading quoted in the hub issue, and never by what
  another port answers. The conformance suite finds a disagreement; it does not say which port is
  wrong.
- **A change starts from an issue at the hub**, which a commit and a pull request name as
  `Refs ltr8-io/ltr8-iregex#N` and never close: the hub closes an issue, by the rule of its
  `CLAUDE.md`, Issues. Issues are off in this repository, and no pull request is taken from outside
  the project (`CONTRIBUTING.md`): a change is made in every port at once. A change of prose alone,
  the README, this file or a comment, needs no issue and does not move the project version; it
  goes through a pull request like any other.
- **The ports agree on `MAJOR.MINOR`, and the patch is this port's own.** Every port at one
  `MAJOR.MINOR` has the same surface and passes the conformance suite at the hub's tag
  `vMAJOR.MINOR.0`. A minor or major version changes what a caller sees, and is released in every
  port together, on the owner's word for that version; a port with nothing to change still
  releases the number. A patch is this port's alone: a fix to a defect against the suite, to the
  cost or to the build, or what npm alone needs for the packaging, that breaks no dependent. It
  changes no surface and no answer the suite asks for, and moves no other port's number. A
  prerelease is this port's own, spelled `X.Y.Z-rc.N`, and claims no alignment.

The library was developed as `src/regex/` of the TSON TypeScript implementation, written beside the
project's Java port, and against it at `v1.0.0-4-ga773d6a`: it refused what that library refused,
where it refused it, and its tests were that library's tests. A commit imported from there carries
an `Imported-from:` trailer naming the original, and its message speaks of that repository's
layout: `regex/` is `src/` here, and a test named `regex-<name>.test.ts` is `test/<name>.test.ts`.

## Build

**This list is the CI job, in order** (`.github/workflows/ci.yml`).

```bash
npm ci
npm run typecheck
npm run lint
npm run format:check
scripts/fetch-suite.sh   # the conformance suite at SUITE_PIN, into .suite/
npm test
npm run build            # tsup, ESM + CJS + dts
npm run check:package    # publint + are-the-types-wrong
npm run smoke            # packs, installs into a throwaway project, imports it both ways
```

CI runs the job on Node 24, the oldest `package.json` admits, and on the newest released line, each
with its own Unicode data.

The port passes the project's conformance suite, the hub's `conformance/cases/` at the hub commit
`SUITE_PIN` names. `scripts/fetch-suite.sh` brings it into `.suite/`, from `../ltr8-iregex` when
that holds the commit and from GitHub otherwise, and does nothing when `.suite/` already holds it.
`test/conformance.test.ts` is its reader, written to that directory's `README.md`: one test a file,
each naming every case of its file that failed. It fails, saying to run the script, when `.suite/`
is absent or holds another commit. A failing case is a defect of the port or of the case, and either
is an issue at the hub; the reader is never adjusted to pass it. Moving the pin is a change like any
other, and moves the number of cases of each file, which the reader asserts in `EXPECTED`. `.suite/`
is ignored by git, Prettier and ESLint, and is outside what `tsc`, the build and the package see.

Packing builds first (`prepack`), so an archive made by `npm pack` or any publish holds the source
at hand, never a `dist/` left from an earlier build.

## Shipping a change

All work reaches `main` through a pull request, prose included: nothing is committed to `main`
directly. `main` is protected: a change to it requires a pull request, and the checks `Node 24`
and `Node 26` passed on it. They are the CI job's names by its matrix, and the checks required
move when the matrix does. A commit to a branch waits for nothing. What waits for the owner's word
is a release, its tag and its publishing ([Releasing](#releasing)), and a change of this
repository's settings, the checks `main` requires among them; nothing else does, and the word for
one of these is not the word for the next.

1. The work starts from the hub issue it serves, on a branch from an up-to-date `main`. Each commit
   names the issue as `Refs ltr8-io/ltr8-iregex#N`, never with a closing keyword (`Closes`,
   `Fixes`), which would close it at the merge. A change of prose alone needs no issue.
2. Before the pull request is opened:
   - the whole of [Build](#build), every command in its order, the fetch of the suite included, on
     Node 24 and on the newest Node line CI runs (`ci.yml`'s matrix);
   - for a fix, its test shown to fail without the fix;
   - `README.md` kept true to what the change makes so, the [Invariants](#invariants) kept and each
     still held by the test it names, and this file kept true;
   - the hub's open issues swept for any the branch settles
     (`gh issue list -R ltr8-io/ltr8-iregex`), each named by a commit.
3. The pull request names each issue as `Refs ltr8-io/ltr8-iregex#N`, never with a closing keyword,
   and the hub issue links the pull request.
4. A CI result is believed only once its commit is the pull request's head: the `headSha` of the
   run (`gh run list --branch <branch> --json headSha,conclusion`) is the `headRefOid` of the pull
   request (`gh pr view <n> --json headRefOid`).
5. A pull request of code is assessed by an agent that did not write it, given the project and the
   pull request and nothing else. A finding goes back to the writer, and the pull request is
   assessed again. A pull request of documentation alone needs no assessment.
6. The manager merges the pull request with a merge commit, `gh pr merge <n> --merge`: one of code
   when its checks pass and its assessment is clean, one of documentation alone when its checks
   pass.
7. The manager then deletes the merged branch, on GitHub and in the local clone, each only where
   the list of branches merged into `origin/main` names it:

   ```bash
   git switch main && git pull --ff-only && git fetch --prune origin
   if git branch -r --merged origin/main --format='%(refname:short)' |
       grep -qx 'origin/<branch>'; then
     git push origin --delete <branch>
   fi
   if git branch --merged origin/main --format='%(refname:short)' | grep -qx '<branch>'; then
     git branch -d <branch>
   fi
   ```

   A branch not merged is in neither list and stays. `git branch -d` alone is no guard: it judges
   a branch that tracks its own pushed branch against that, not `main`, and deletes it unmerged.

## Releasing

A release goes to npm, and once published a version is permanent. A release waits for the owner's
word for that version: its tag, and its publishing, which is the owner's own act. A minor or major
version is the project's, set at the hub, and every port releases it together, under the rules of
the hub's `docs/releasing.md`; a patch and a prerelease are this port's own, released here alone.
No npm token is stored anywhere.
`.github/workflows/release.yml` is the package's trusted publisher on npm, allowed to stage and
nothing more, and staging publishes nothing.

1. A pull request sets the version to the release, in `package.json` and `package-lock.json` alike
   (`npm version <version> --no-git-tag-version`), and once it is merged, its commit on `main` is
   tagged `v<version>` on the owner's word for that version.
2. Pushing the tag runs the release workflow. It refuses a tag that is not `v` and the version
   `package.json` states, or whose commit is not on `main`, and an npm that cannot stage, runs the
   steps of the CI job, and ends with `npm stage publish --provenance`, under the tag `latest`, or
   `next` for a prerelease. npm holds the version and shows it to nobody.
3. The owner looks at what is held (`npm stage list @ltr8/iregex`, `npm stage download <stage-id>`)
   and publishes it with `npm stage approve <stage-id>`, or on npmjs.com; either asks for the
   owner's second factor. Nothing else publishes it. `npm stage reject <stage-id>` discards it, and
   the version may then be staged again.

The `npm stage` commands need npm 11.15.0 or later, the first version that has them. The workflow
installs no npm and stages with the one its Node brings, so it states the same number (`needed`, in
the step "Refuse an npm that cannot stage") and stops before it installs or builds anything where
that npm is older. The order is semver's: a prerelease of 11.15.0 is refused, a prerelease
preceding its release, and 11.9.0 is older than 11.15.0.

Version 1.0.0 carries no provenance: the owner staged it, signed in, the package having no trusted
publisher then.

A workflow with no trusted publisher fails its last step with E401, after a token exchange that
answers "package not found" whether or not the package exists. `npm trust list @ltr8/iregex` shows
the trusted publisher, and `npm trust github @ltr8/iregex --file release.yml --repo
ltr8-io/ltr8-iregex-typescript --allow-stage-publish` makes it again.

## Conventions

- No runtime dependency outside the ltr8 family. Node 24 or later and current browsers: no Node
  built-in and no DOM API in `src/`, which `tsconfig.json`'s empty `types` enforces.
- Functions over plain data. The only classes are the three errors, since `instanceof` and a stack
  trace need one. Their union, `IRegexParserError`, is a type and a guard, `isIRegexParserError`,
  not a base class: each kind keeps its host's class, `Error` for the syntax error and `RangeError`
  for the other two.
- **A comment says why, never what.** Present tense, current contract: no dates, no "used to", no
  "no longer". An edit deletes the comments it makes untrue.
- The public surface (`parseIRegex`, `iregexParser`, `IRegexParser`, `IRegexParserOptions`,
  `IRegex`, `IRegexSyntaxError`, `IRegexConstraintError`, `IRegexLimitError`, `IRegexParserError`,
  `isIRegexParserError`, `GeneralCategorySource`) is the one place a comment says what: what a
  caller may pass and what comes back.
- A behaviour is pinned by a test that asserts results exactly, and a fix's test is shown to fail
  without the fix.
- No literal control, BOM, NEL, LS or PS character and no lone surrogate in source or tests:
  `\uXXXX` escapes.
- `noUncheckedIndexedAccess` is on and non-null assertions are not used: an indexed read is
  written `?? 0` where the index is in bounds by construction.

## Invariants

Each is easy to break silently; the test that holds it is named.

- `\p{..}` is answered by the host (`src/hostCategories.ts`) unless the caller passes a source of
  categories, a function answering the two-letter alias. The library carries no category table and
  neither detects nor reports a Unicode version; a test of a category uses a code point whose
  category is the same in every Unicode version from 15.0 on (`general-category.test.ts`,
  `host-categories.test.ts`). A source's answer that is not one of the 29 two-letter categories a
  scalar value can have is a `RangeError` from `matches` (`category-source.test.ts`).
- The syntax tree and the category vocabulary are not exported; the runtime exports are exactly
  `parseIRegex`, `iregexParser`, `isIRegexParserError`, `IRegexSyntaxError`,
  `IRegexConstraintError` and `IRegexLimitError`, a parsed pattern has exactly `pattern` and
  `matches`, and a parser exactly `parse` (`surface.test.ts`).
- Every parse is one of `iregexParser`'s, which judges the pattern's length first, in code points,
  a lone surrogate one, by ltr8-unicode-units' bounds: 1,024 by default and 8,192 at most. Its
  options are checked at run time, a `NaN` admitting every pattern otherwise
  (`pattern-length.test.ts`, and the suite's `lengths` family). A test that needs a pattern longer
  than any parser admits uses `helpers.ts`'s `matcherOfAny`.
- `IRegexConstraintError` has no position, and carries as `bound` the `minLength` or `maxLength`
  the pattern was held to (`pattern-length.test.ts`). No kind of refusal extends another
  (`pattern-length.test.ts`, `limit-refusal.test.ts`).
- The expansion past 200,000 instructions, groups nested more than 1,000 deep and a quantifier's
  count past 2^31 - 1 are limits, which no option moves, each an `IRegexLimitError` with its
  `limit`, its `bound` and the `position` the syntax error would give, and no syntax error. Each
  figure is in `src/limits.ts` alone, which the parser, the compiler and the error read
  (`limit-refusal.test.ts`). The suite's README lists the limits by their descriptions in its
  section The limits, and `conformance.test.ts` reads that list, by the `suiteLimits` of the suite
  reader the ltr8 TypeScript ports share, and holds every case refused with one of them to the
  limit error.
- A parse judges the expansion limit and compiles; `matches` throws none of the parse's errors.
  `sizeOf` and the builder count alike, which `compileNfa` checks on every
  pattern (`expansion-limit.test.ts`).
- The builder walks each node once and makes a later copy of an atom by moving the first copy's
  instructions, never by walking it again, and skips the required copies of an atom that emits
  nothing: compiling costs the tree and the instructions, never a quantity
  (`expansion-limit.test.ts`). An optional copy costs its `SPLIT` whether or not its atom emits
  anything, counted as any atom's is: `(){0,199999}` and `(){7,199999}` fit, and `(){0,200000}`,
  `(){1,200001}` and `(){0,2147483647}` are refused (`conformance.test.ts`, through the suite's
  `quantifiers.ceiling.15` to `19`).
- Nothing recurses over the pattern: the parser keeps its open groups on a heap stack, and sizing,
  finding the crossing and building iterate. A recursive walk would fail the small-stack tests
  (`nesting-limit.test.ts`, `helpers.ts`'s `onASmallStack`).
- A class or category escape compiles once to a test that every copy shares; a test is a binary
  search and at most one question to the category source, never a pass over the members
  (`code-point-set.test.ts`).
- A refusal holds nothing of the pattern, as the suite README's rule (The tools) states for every
  port: no message, field or cause of `IRegexSyntaxError`, `IRegexConstraintError` or
  `IRegexLimitError` holds a character of the pattern or a value made from it, a quantifier's
  bounds or a category's name among them, and no error keeps a host's error as its cause. A syntax
  error's or a limit error's `description` is one of the README's fixed set and its message is
  `<description> (at position N)`; a constraint error's message is its description, which states
  the bound. The errors' own fields are exactly `name`, `description` and `position`; `name`,
  `constraint`, `bound` and `description`; or `name`, `limit`, `bound`, `description` and
  `position` (`no-input.test.ts`, `refusal-message.test.ts`, and every message of the suite). A
  category source's answer a `RangeError` refuses is shown whole in single quotes, what could
  break, forge or reorder a log line written `\uXXXX`, being the caller's own source's answer and
  no part of the pattern; the message names the code point asked about. The hub's differential
  harness compares both between ports, every port showing the answer so
  (`category-source.test.ts`).
- `IRegexSyntaxError.position` and `IRegexLimitError.position` are the code-point index of the
  first code point of the construct refused, a construct cut short by the end included
  (`refusal-position.test.ts`).
- An input holding a lone surrogate matches no pattern, and the category source is never asked
  about one (`lone-surrogate.test.ts`).
- The thread lists and closure stack are fixed at the program's size, which bounds them only while
  an epsilon instruction has at most two targets and is expanded at most once per closure
  (`closure-stack.test.ts`).
- A program of at most 256 stopping instructions and 1,024 in all is matched by sets of bits, its
  closures taken when built, and a larger one by thread lists; both must answer alike
  (`closure-stack.test.ts` runs each random pattern on both, `match-path.test.ts` the boundary).
  A word is 32 bits, what a JavaScript bitwise operation works on.
- Every case of the conformance suite at the commit `SUITE_PIN` names passes, none skipped: a
  JavaScript string holds a lone surrogate, so the suite's rule for skipping the cases that hold
  one never applies (`conformance.test.ts`).
- `matches` keeps nothing between calls: a category source may match from within a match
  (`reentrant-match.test.ts`).

## Its design in TypeScript

What follows is this port's own, chosen for the language; none of it changes what a pattern is
refused for or what it matches. Where the ports differ on purpose, the project lists, each port
against the others, at the hub's `docs/differences.md`; a difference is deliberate only when it is
written down there.

- A category source answers the two-letter alias (`'Lu'`), the Unicode Character Database's own
  vocabulary, JavaScript having no constants for the general categories.
- Words are 32 bits, what a JavaScript bitwise operation works on, so the path that allocates no
  array covers 31 character tests.
- No test counts what a match allocates: a JavaScript host offers no count of what a call
  allocates. Nor is there a test of equality, hashing, a string form or `null`: an `IRegex` is a
  plain object, whose members `surface.test.ts` holds.
- The small-stack tests use up the stack by recursion, a JavaScript host offering no thread of a
  chosen stack size, so the share of the stack they leave varies by run (`helpers.ts`'s
  `onASmallStack`).
