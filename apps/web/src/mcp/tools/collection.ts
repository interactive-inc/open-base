import { historyExceptionInputSchema } from "@/api/http/app/history-exception-input"
import { stepUpToken } from "@/mcp/lib/step-up-token"
import { stepUpNote } from "@/mcp/lib/step-up-note"
import { intentNote } from "@/mcp/lib/intent-note"
import { grantInputSchema } from "@/api/http/app/grant-input"
import { inspectInputSchema } from "@/api/http/app/inspect-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { registerApiTool } from "@/mcp/lib/api-tool"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { appInputSchema } from "@/api/http/app/app-input"
import { searchInputSchema } from "@/api/http/app/search-input"

export function registerCollectionTools(server: McpServer) {
  registerApiTool(server, {
    name: "change_collection",
    description:
      "With explicit user intent, draft or publish an app, create or correct a record, close an active record or void a mistake. Use stable IDs and reuse the commandId only for identical retries. Start versions at zero for a new draft. Omit the owner field for self service. Corrections preserve omitted fields. Use null to clear an existing optional value.",
    annotations: toolAnnotations.destructive,
    input: { command: appInputSchema },
    request: ({ command }) => ({ path: "/app/collections", method: "POST", json: command }),
  })
  registerApiTool(server, {
    name: "search_collection",
    description:
      "Search permitted records and fields of a published app collection. Use field IDs for filters and ordering. Use missing for unset fields, cleared for removed values and eq with an empty string for blank text.",
    annotations: toolAnnotations.readOnly,
    input: { query: searchInputSchema },
    request: ({ query }) => ({ path: "/app/collections/search", method: "POST", json: query }),
  })

  registerApiTool(server, {
    name: "inspect_collection",
    description:
      "Discover available apps and collections (catalog), compare a draft or prior version with the published definition, including access changes and migration needs (definition), or audit record history (history).",
    annotations: toolAnnotations.readOnly,
    input: { query: inspectInputSchema },
    request: ({ query }) => ({ path: "/app/collections/inspect", method: "POST", json: query }),
  })

  registerApiTool(server, {
    name: "set_collection_agent_access",
    description:
      "Grant or revoke access to one published app version for a dedicated agent credential for at most 24 hours. " +
      intentNote +
      " " +
      stepUpNote,
    annotations: toolAnnotations.destructive,
    input: { command: grantInputSchema, step_up_token: stepUpToken },
    request: ({ command, step_up_token }) => ({
      path: "/app/collections/grants",
      method: "POST",
      json: command,
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "manage_collection_history_exception",
    description:
      "Issue one exceptional read of the latest 20 revisions of one record to another person for up to 15 minutes, use it once, revoke it or review it. As a human manager, use action pending with appId and reason to list exceptions you can review, without reading history. Optionally filter by collectionId and status (used, revoked, expired). Continue with after and the same filters, up to 100 items per page. " +
      intentNote +
      " " +
      stepUpNote,
    annotations: toolAnnotations.destructive,
    input: { command: historyExceptionInputSchema, step_up_token: stepUpToken },
    request: ({ command, step_up_token }) => ({
      path: "/app/collections/exceptions",
      method: "POST",
      json: command,
      stepUpToken: step_up_token,
    }),
  })
}
