import { AsyncLocalStorage } from "node:async_hooks"

type Invocation = { id: string; tool: string }

export const invocation = new AsyncLocalStorage<Invocation>()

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
  if (!dataset) {
    return
  }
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
