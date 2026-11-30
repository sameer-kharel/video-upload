// HTTP Range support (single ranges only), so browsers can resume downloads.

/** Inclusive byte range, like the HTTP header: bytes=start-end */
export type ByteRange = { start: number; end: number };

/**
 * Parses a `Range` header for a resource of `size` bytes.
 * Returns null when the header is absent or should be ignored (malformed,
 * multi-range or invalid), which means "send the whole file".
 */
export function parseRange(
  header: string | null | undefined,
  size: number,
): ByteRange | "unsatisfiable" | null {
  if (!header) return null;
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!match) return null;
  const [, startText, endText] = match;
  if (startText === "" && endText === "") return null;

  if (startText === "") {
    // Suffix range: the last N bytes.
    const length = Number(endText);
    if (!Number.isSafeInteger(length)) return null;
    if (length === 0 || size === 0) return "unsatisfiable";
    return { start: Math.max(0, size - length), end: size - 1 };
  }

  const start = Number(startText);
  if (!Number.isSafeInteger(start)) return null;
  if (start >= size) return "unsatisfiable";
  if (endText === "") return { start, end: size - 1 };

  const end = Number(endText);
  if (!Number.isSafeInteger(end) || end < start) return null;
  return { start, end: Math.min(end, size - 1) };
}
