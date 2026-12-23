import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { measure } from "@/lib/telemetry"
import { toolInvocation } from "@/lib/tool-invocation"
import { rayId } from "@/lib/ray-id"
import { timed } from "@/lib/timed"

// ツール名はサーバーの登録時に確定し、クライアントが送った文字列を記録しない。
export function observeTools(
  server: McpServer,
  channel: "mcp" | "connector",
  ray: string | undefined,
  tracing?: Tracing,
  metrics?: AnalyticsEngineDataset,
) {
  return new Proxy(server, {
    get(target, key) {
      if (key !== "registerTool" && key !== "tool") {
        return Reflect.get(target, key, target)
      }
      return (tool: string, ...params: unknown[]) => {
        const handler = params.pop()
        if (typeof handler !== "function") {
          throw new Error("Invalid tool registration")
        }
        const wrapped = (...args: unknown[]) => {
          const id = crypto.randomUUID()
          return toolInvocation.run({ id, tool }, () =>
            timed(tracing, "mcp.tool", async (span) => {
              const started = Date.now()
              span?.setAttribute("mcp.tool.name", tool)
              span?.setAttribute("mcp.call.id", id)
              span?.setAttribute("mcp.channel", channel)
              let failed = true
              try {
                const result: unknown = await Reflect.apply(handler, undefined, args)
                failed = !!(
                  result &&
                  typeof result === "object" &&
                  "isError" in result &&
                  result.isError
                )
                return result
              } finally {
                span?.setAttribute("mcp.failed", failed)
                measure(
                  metrics,
                  "mcp",
                  tool,
                  channel,
                  failed ? "failed" : "succeeded",
                  Math.max(0, Date.now() - started),
                )
                console.log(
                  JSON.stringify({
                    event: "mcp_tool",
                    tool,
                    channel,
                    call_id: id,
                    ray_id: rayId(ray),
                    outcome: failed ? "failed" : "succeeded",
                    duration_ms: Math.max(0, Date.now() - started),
                  }),
                )
              }
            }),
          )
        }
        return Reflect.apply(target[key], target, [tool, ...params, wrapped])
      }
    },
  })
}
