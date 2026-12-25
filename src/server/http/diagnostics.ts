// Never log raw provider/SQL messages, request bodies, URLs, or credentials.
// Known codes and application stack locations suffice to correlate failures.
export function diagnostic(error: unknown): Record<string, unknown> {
  if (!(error instanceof Error)) return { errorType: typeof error };
  const cause =
    error.cause && typeof error.cause === "object" ? error.cause : error;
  const code =
    "code" in cause &&
    typeof cause.code === "string" &&
    /^[A-Za-z0-9_-]{1,64}$/.test(cause.code)
      ? cause.code
      : undefined;
  const name = /^[A-Za-z0-9_$.-]{1,64}$/.test(error.name)
    ? error.name
    : "Error";
  const stack = error.stack
    ?.split("\n")
    .slice(1)
    .map(
      (frame) =>
        frame.match(
          /(?:src\/|\.next\/server\/)[A-Za-z0-9_./\-\[\]]+:\d+:\d+/,
        )?.[0],
    )
    .filter((frame): frame is string => !!frame)
    .slice(0, 8);
  return {
    name,
    ...(code ? { code } : {}),
    ...(stack?.length ? { stack } : {}),
  };
}

export function providerDiagnostic(metadata: unknown) {
  if (!metadata || typeof metadata !== "object") return diagnostic(metadata);
  const record = metadata as Record<string, unknown>;
  return {
    ...(typeof record.status === "number" && Number.isInteger(record.status)
      ? { status: record.status }
      : {}),
    ...(typeof record.code === "string" &&
    /^[A-Za-z0-9_-]{1,64}$/.test(record.code)
      ? { code: record.code }
      : {}),
    ...(typeof record.component === "string" &&
    /^[A-Za-z0-9_-]{1,64}$/.test(record.component)
      ? { component: record.component }
      : {}),
    ...(record.err instanceof Error ? diagnostic(record.err) : {}),
  };
}
