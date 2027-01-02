import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { currentClient } from "@/mcp/lib/current-client"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import type { RequestOptions } from "@/mcp/lib/request-options"

// 各一覧の本人確認と開示範囲を使う。申請本文、成果、証拠、認証の情報はこの案内に含めない。
const applications = z.object({
  total: z.number().int().nonnegative(),
  data: z
    .array(
      z.object({
        id: z.number().int().positive(),
        template_name: z.string(),
        created_at: z.string(),
      }),
    )
    .max(10),
})
const tasks = z.object({
  workItems: z
    .array(
      z.object({
        id: z.uuid().lowercase(),
        title: z.string(),
        revision: z.number().int().positive(),
        dueAt: z.string().nullable(),
        state: z.enum(["offered", "active", "review_pending"]),
        handover: z.object({ id: z.uuid().lowercase() }).nullable(),
      }),
    )
    .max(10),
  nextCursor: z.uuid().lowercase().nullable(),
})
const notifications = z.object({ unread_count: z.number().int().nonnegative() })

/** 権限不足だけを区別する。通信失敗や読めない応答をゼロ件と答えない。 */
async function read<T>(path: string, query: RequestOptions["query"], schema: z.ZodType<T>) {
  const response = await currentClient().send(path, query ? { query } : {})
  if (!response.ok) {
    await response.body?.cancel()
    if (response.status === 403) {
      return null
    }
    throw new Error("Workday unavailable (HTTP " + response.status + ")")
  }
  const parsed = schema.safeParse(await response.json().catch(() => null))
  if (!parsed.success) {
    throw new Error("Workday response unavailable")
  }
  return parsed.data
}

export function registerWorkdayTool(server: McpServer) {
  server.registerTool(
    "get_my_workday",
    {
      description:
        "Start here for what needs my attention. Read my pending application decisions, work items that need my action and unread notification count. Shows the first ten from each list and how to continue. Open decision URLs in a browser. Separate reads, not an exhaustive search of other business records. Never approves or marks anything read.",
      inputSchema: {},
      annotations: toolAnnotations.readOnly,
    },
    async () => {
      const origin = currentClient().origin
      const requests = await read(
        "/company/application-requests/inbox",
        { limit: 10, sort: "created_at_asc" },
        applications,
      )
      const work = await read("/work/tasks", { inbox: true, limit: 10 }, tasks)
      const notices = await read("/system/notifications/unread-count", undefined, notifications)
      return jsonResult({
        applications:
          requests === null
            ? { status: "not_permitted" }
            : {
                status: "checked",
                total: requests.total,
                items: requests.data.map((item) => ({
                  ...item,
                  decision_url: new URL("/decisions/applications/" + item.id, origin).href,
                })),
                next:
                  requests.total > requests.data.length
                    ? {
                        tool: "list_inbox_applications",
                        arguments: {
                          sort: "created_at_asc",
                          offset: requests.data.length,
                          limit: 10,
                        },
                      }
                    : null,
              },
        work:
          work === null
            ? { status: "not_permitted" }
            : {
                status: "checked",
                items: work.workItems.map((item) => ({
                  ...item,
                  next:
                    item.handover !== null
                      ? "check_handover"
                      : item.state === "offered"
                        ? "check_offer"
                        : item.state === "active"
                          ? "continue_work"
                          : "review_result",
                  decision_url:
                    item.handover === null && item.state === "review_pending"
                      ? new URL("/decisions/tasks/" + item.id, origin).href
                      : null,
                })),
                next: work.nextCursor
                  ? {
                      tool: "list_work_items",
                      arguments: { after: work.nextCursor, inbox: true, limit: 10 },
                    }
                  : null,
              },
        notifications:
          notices === null
            ? { status: "not_permitted" }
            : {
                status: "checked",
                ...notices,
                next:
                  notices.unread_count > 0
                    ? { tool: "list_notifications", arguments: { read: false } }
                    : null,
              },
      })
    },
  )
}
