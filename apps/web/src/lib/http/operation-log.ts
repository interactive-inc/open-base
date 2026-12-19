import { invocation, rayId, measure } from "@/lib/http/telemetry"
import { requestChannel } from "@/lib/http/request-channel"

const operations = new Map([
  ["/app/collections", "collection_change"],
  ["/app/collections/inspect", "collection_inspect"],
  ["/app/collections/search", "collection_search"],
  ["/app/collections/grants", "collection_agent_grant"],
  ["/app/collections/exceptions", "collection_history_exception"],
])

export function appOperation(path: string) {
  return operations.get(path)
}
export function logOperation(input: {
  route: string
  metrics?: AnalyticsEngineDataset
  all: boolean
  path: string
  requestId: string
  ray: string | undefined
  status: number
  started: number
}) {
  const operation = appOperation(input.path)
  if (!operation && !input.all) return
  const { status, requestId, ray } = input
  const channel = requestChannel.getStore() ?? "api"
  const outcome =
    status === 401 || status === 403 ? "denied" : status >= 400 ? "failed" : "succeeded"
  const duration = Math.max(0, Date.now() - input.started)
  measure(input.metrics, "api", operation ?? input.route, channel, outcome, duration, status)
  console.log(
    JSON.stringify({
      event: operation ? "app_operation" : "api_operation",
      route: input.route,
      call_id: invocation.getStore()?.id,
      operation,
      request_id: requestId,
      ray_id: rayId(ray),
      channel,
      status,
      outcome,
      duration_ms: duration,
    }),
  )
}
