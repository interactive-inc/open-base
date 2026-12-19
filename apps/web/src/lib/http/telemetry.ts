import { AsyncLocalStorage } from "node:async_hooks"

type Invocation = { id: string; tool: string }
export const invocation = new AsyncLocalStorage<Invocation>()

export function rayId(ray?: string) {
  return ray && /^[0-9a-f]{16,32}(-[A-Z]{3})?$/i.test(ray) ? ray.split("-")[0] : undefined
}
export function timed<T>(
  tracing: Tracing | undefined,
  name: string,
  run: (span?: Span) => Promise<T>,
) {
  return tracing?.enterSpan ? tracing.enterSpan(name, (span) => run(span)) : run()
}

// 集計キーは操作種別だけとし、要求・主体・業務データの識別子を含めない。
export function measure(
  dataset: AnalyticsEngineDataset | undefined,
  kind: "api" | "mcp" | "query" | "cron" | "ingress",
  operation: string,
  channel: string,
  outcome: string,
  duration: number,
  status = 0,
  read = 0,
  written = 0,
) {
  if (!dataset) return
  try {
    dataset.writeDataPoint({
      indexes: [kind],
      blobs: [operation, channel, outcome],
      doubles: [duration, status, read, written],
    })
  } catch {
    console.warn('{"event":"operation_metric_failed"}')
  }
}
