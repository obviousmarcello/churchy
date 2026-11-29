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
