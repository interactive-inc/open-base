import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { currentClient } from "@/mcp/lib/current-client"

/** 判断の画面。申請は番号、評価シートと作業はUUIDで開く。画面はオリジン直下にあり `/api` を付けない。 */
const pages = {
  application: { path: "/decisions/applications", id: /^[1-9]\d{0,15}$/ },
  work_item: {
    path: "/decisions/tasks",
    id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  },
  review_sheet: {
    path: "/decisions/reviews",
    id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i,
  },
} as const

/** 承認・却下・差し戻しは人がブラウザーで行う。MCPは開く画面のURLを返すだけで判断を記録しない。 */
export function registerDecisionTools(server: McpServer) {
  // 旧クライアントの操作名も、判断を行わず対象の画面だけを案内する。
  for (const name of ["approve_work_item", "return_work_item"]) {
    server.registerTool(
      name,
      {
        description:
          "Return the work result decision page for a person to review. This never records approval or a return. Pass only the work item ID.",
        inputSchema: { id: z.uuid().lowercase() },
        annotations: toolAnnotations.readOnly,
      },
      async ({ id }) => decisionLink(pages.work_item.path, id),
    )
  }
  server.registerTool(
    "get_decision_url",
    {
      description:
        "Return the browser page where a person approves, rejects or returns an application request, a review sheet or a work result. Approve, reject and return are done by a person in the browser; this tool only returns the URL to open and never records a decision. Use an application request number or a review sheet or work item UUID.",
      inputSchema: {
        kind: z.enum(["application", "review_sheet", "work_item"]),
        id: z.string().min(1).max(128),
      },
      annotations: toolAnnotations.readOnly,
    },
    async ({ kind, id }) => {
      const page = pages[kind]
      if (!page.id.test(id)) {
        return {
          isError: true,
          content: [
            {
              type: "text" as const,
              text:
                kind === "application"
                  ? "id must be an application request number"
                  : "id must be a UUID",
            },
          ],
        }
      }
      return decisionLink(page.path, id)
    },
  )
}

function decisionLink(path: string, id: string) {
  const url = new URL(`${path}/${id}`, currentClient().origin).toString()
  return {
    content: [
      {
        type: "text" as const,
        text: JSON.stringify(
          {
            url,
            instruction:
              "Ask a person to open this URL in a browser and decide there. No decision was recorded.",
          },
          null,
          2,
        ),
      },
    ],
  }
}
