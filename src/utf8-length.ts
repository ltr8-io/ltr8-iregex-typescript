/**
 * The length of a text in UTF-8, in bytes, against a limit. A UTF-16 unit is one byte to three: a
 * surrogate pair is four, and a lone surrogate, which UTF-8 does not have, counts as three. So each
 * is counted as one and has at most two more, and a check stops as soon as the units left can change
 * nothing either way: at once, for most texts.
 */

/** Whether `text` is more than `maxBytes` bytes of UTF-8. */
export function isLongerThan(text: string, maxBytes: number): boolean {
  let spare = maxBytes - text.length;
  for (let i = 0; spare >= 0 && spare < 2 * (text.length - i); i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x800) {
      spare -= 2;
      if (isPair(text, i)) i++;
    } else if (c >= 0x80) {
      spare--;
    }
  }
  return spare < 0;
}

/** Whether `text` is fewer than `minBytes` bytes of UTF-8. */
export function isShorterThan(text: string, minBytes: number): boolean {
  let missing = minBytes - text.length;
  for (let i = 0; missing > 0 && missing <= 2 * (text.length - i); i++) {
    const c = text.charCodeAt(i);
    if (c >= 0x800) {
      missing -= 2;
      if (isPair(text, i)) i++;
    } else if (c >= 0x80) {
      missing--;
    }
  }
  return missing > 0;
}

/** Whether a surrogate pair starts at `i`: four bytes, of two units and two more. */
function isPair(text: string, i: number): boolean {
  const high = text.charCodeAt(i);
  // NaN past the end, and so in no range.
  const low = text.charCodeAt(i + 1);
  return high >= 0xd800 && high <= 0xdbff && low >= 0xdc00 && low <= 0xdfff;
}
