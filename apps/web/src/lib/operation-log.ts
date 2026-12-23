import { measure } from "@/lib/telemetry"
import { toolInvocation } from "@/lib/tool-invocation"
import { rayId } from "@/lib/ray-id"
import { requestChannel } from "@/lib/request-channel"
import { appOperation } from "@/lib/app-operation"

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
  if (!operation && !input.all) {
    return
  }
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
      call_id: toolInvocation.getStore()?.id,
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
