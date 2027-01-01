import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

/** 健康の情報の担当者の指定の履歴。健康の記録は人の本人だけが扱うので、どのツールも読み書きしない。 */
export function registerHealthTools(server: McpServer) {
  server.tool(
    "list_health_information_designations",
    "List who is designated to handle health information, with the approval payload of a proposed designation. This never returns health records: health records and changes to designations are handled only by a person signed in, never through MCP. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      status: z.enum(["proposed", "withdrawn", "designated", "released"]).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/health/designations", { query })),
  )
}
