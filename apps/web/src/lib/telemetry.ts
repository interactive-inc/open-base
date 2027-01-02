// 集計キーは操作種別だけとし、要求・主体・業務データの識別子を含めない。
export function measure(
  dataset: AnalyticsEngineDataset | undefined,
  kind: "api" | "mcp" | "query" | "cron" | "ingress" | "storage",
  operation: string,
  channel: string,
  outcome: string,
  duration: number,
  status = 0,
  read = 0,
  written = 0,
  bytes = 0,
) {
  if (!dataset) {
    return
  }
  try {
    dataset.writeDataPoint({
      indexes: [kind],
      blobs: [operation, channel, outcome],
      doubles: [duration, status, read, written, bytes],
    })
  } catch {
    console.warn('{"event":"operation_metric_failed"}')
  }
}
