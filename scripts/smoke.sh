#!/usr/bin/env bash
# Packs the library, installs the archive into a throwaway project, and loads it as an ES module
# and as CommonJS. The tests run against src/, so nothing else finds an exports map wired wrong or
# a file the archive leaves out.
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

cd "$ROOT"
# Packing builds first, and what the build prints shares stdout with the name npm prints, so the
# archive is found in the directory and not read from the output.
npm pack --silent --pack-destination "$WORK" >/dev/null

cd "$WORK"
npm init --yes >/dev/null
npm install --silent --no-audit --no-fund ./*.tgz

echo "==> the family alone"
# The archive installs itself and @ltr8/unicode-units, its one dependency, and nothing else.
test "$(ls node_modules | grep -v '^\.' | tr '\n' ' ')" = "@ltr8 " &&
  test "$(ls node_modules/@ltr8 | tr '\n' ' ')" = "iregex unicode-units " || {
  echo "smoke: the archive installed more than itself and @ltr8/unicode-units" >&2
  ls -R node_modules | head -20 >&2
  exit 1
}

cat > check.mjs <<'EOF'
import { IRegexLimitError, IRegexSyntaxError, isIRegexParserError, parseIRegex } from '@ltr8/iregex';
import { createRequire } from 'node:module';

const sku = parseIRegex('[A-Z]{3}-[0-9]{4}');
if (!sku.matches('ABC-1234') || sku.matches('ABC-1234 ')) throw new Error('ESM: wrong match');
let refused;
try {
  parseIRegex('\\d{4}');
} catch (error) {
  refused = error;
}
if (!(refused instanceof IRegexSyntaxError) || refused.position !== 0) {
  throw new Error('ESM: wrong refusal');
}
let limited;
try {
  parseIRegex('a{200000}');
} catch (error) {
  limited = error;
}
if (!(limited instanceof IRegexLimitError) || limited.bound !== 200000 || !isIRegexParserError(limited)) {
  throw new Error('ESM: wrong limit');
}

const cjs = createRequire(import.meta.url)('@ltr8/iregex');
if (!cjs.parseIRegex('\\p{Lu}+').matches('ABC')) throw new Error('CommonJS: wrong match');
if (Object.keys(cjs).sort().join() !== 'IRegexConstraintError,IRegexLimitError,IRegexSyntaxError,iregexParser,isIRegexParserError,parseIRegex') {
  throw new Error(`CommonJS: exports ${Object.keys(cjs).join()}`);
}
EOF
echo "==> loads as an ES module and as CommonJS"
node check.mjs

echo "==> carries its licence and notice"
test -f node_modules/@ltr8/iregex/LICENSE
test -f node_modules/@ltr8/iregex/NOTICE

echo "smoke: OK"
