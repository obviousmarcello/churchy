/** Safe diagnostics of a thrown value: class, short code, failing syscall and the top stack frames (code paths only). */
export function describeFailure(error: unknown): Record<string, unknown> {
  const e = (error ?? {}) as { code?: unknown; syscall?: unknown; stack?: unknown };
  const short = (v: unknown, max: number) =>
    typeof v === "string" && v.length <= max ? v : undefined;
  const frames =
    typeof e.stack === "string"
      ? e.stack
          .split("\n")
          .filter((l) => l.trim().startsWith("at "))
          .slice(0, 5)
          .map((l) =>
            l
              .trim()
              .replace(/\(?file:\/\/[^)]*\)?/g, "")
              .slice(0, 140),
          )
      : undefined;
  return {
    name: error instanceof Error ? error.name : typeof error,
    code: short(e.code, 24),
    syscall: short(e.syscall, 24),
    frames,
  };
}

/**
 * The SHAPE of a connection string for diagnostics: categories, lengths and flags only. Never the
 * host name, user, password or database name.
 */
export function describeConnectionString(raw: string | undefined): Record<string, unknown> {
  if (raw === undefined) return { present: false };
  const flags = {
    present: true,
    length: raw.length,
    hasWhitespace: /\s/.test(raw),
    hasQuote: /["'`]/.test(raw),
    startsWithScheme: /^postgres(ql)?:\/\//.test(raw),
  };
  try {
    const u = new URL(raw);
    const host = u.hostname;
    const user = decodeURIComponent(u.username);
    return {
      ...flags,
      scheme: u.protocol,
      hostKind: host.endsWith(".pooler.supabase.com")
        ? "pooler"
        : /^db\.[a-z0-9]+\.supabase\.co$/.test(host)
          ? "direct"
          : host === ""
            ? "empty"
            : "other",
      hostLength: host.length,
      hostHasUppercase: /[A-Z]/.test(host),
      port: u.port === "" ? "default" : u.port,
      userIsPlatformLogin:
        user === "churchy_platform_login" || user.startsWith("churchy_platform_login."),
      userHasProjectSuffix: user.includes("."),
      hasPassword: u.password !== "",
      dbNameLength: u.pathname.replace("/", "").length,
    };
  } catch {
    return { ...flags, parsed: false };
  }
}
