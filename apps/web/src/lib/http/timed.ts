export function timed<T>(
  tracing: Tracing | undefined,
  name: string,
  run: (span?: Span) => Promise<T>,
) {
  return tracing?.enterSpan ? tracing.enterSpan(name, (span) => run(span)) : run()
}
