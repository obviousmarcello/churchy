/**
 * The masthead lockup is two lines: the church's own name, then what kind of community it is
 * (Plébánia / Egyházközség / Gyülekezet). The descriptor is taken from the full name when it
 * extends the short name, then from a trailing word of the name, and last from the denomination's
 * community term. User-provided names are never suffixed with generated text.
 */
export function mastheadLockup(
  name: string,
  shortName: string | null | undefined,
  community: string,
): { first: string; second: string } {
  const full = name.trim();
  const short = (shortName ?? "").trim() || full;
  if (short.length < full.length && full.toLowerCase().startsWith(short.toLowerCase())) {
    const rest = full.slice(short.length).trim();
    if (rest) return { first: short, second: rest };
  }
  const words = short.split(/\s+/);
  const last = words[words.length - 1] ?? "";
  if (words.length >= 3 || (words.length === 2 && last.toLowerCase() === community.toLowerCase())) {
    return { first: words.slice(0, -1).join(" "), second: last };
  }
  return { first: short, second: community };
}
