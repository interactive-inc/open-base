import { historyException } from "@open-base/core/app/collection/domain/definitions/history-exception.definition"
import { stepUpToken, stepUpNote, intentNote } from "@/mcp/lib/tool-inputs"
import { grantCommand } from "@open-base/core/app/collection/domain/definitions/agent-grant.definition"
import { inspectApp } from "@open-base/core/app/collection/domain/definitions/inspect.definition"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { registerApiTool, destructive, readOnly } from "@/mcp/lib/api-tool"
import { appCommand } from "@open-base/core/app/collection/domain/definitions/command.definition"
import { appSearch } from "@open-base/core/app/collection/domain/definitions/search.definition"

export function registerCollectionTools(server: McpServer) {
  registerApiTool(server, {
    name: "collection_change",
    description:
      "With explicit user intent, draft or publish an app, create or correct a record, close an active record or void a mistake. Use stable IDs and reuse the commandId only for identical retries. Start versions at zero for a new draft. Omit the owner field for self service. Corrections preserve omitted fields. Use null to clear an existing optional value.",
    annotations: destructive,
    input: { command: appCommand },
    request: ({ command }) => ({ path: "/app/collections", method: "POST", json: command }),
  })
  registerApiTool(server, {
    name: "collection_search",
    description:
      "Search permitted records and fields of a published app collection. Use field IDs for filters and ordering. Use missing for unset fields, cleared for removed values and eq with an empty string for blank text.",
    annotations: readOnly,
    input: { query: appSearch },
    request: ({ query }) => ({ path: "/app/collections/search", method: "POST", json: query }),
  })

  registerApiTool(server, {
    name: "collection_inspect",
    description:
      "Discover available apps and collections (catalog), compare a draft or prior version with the published definition, including access changes and migration needs (definition), or audit record history (history).",
    annotations: readOnly,
    input: { query: inspectApp },
    request: ({ query }) => ({ path: "/app/collections/inspect", method: "POST", json: query }),
  })

  registerApiTool(server, {
    name: "collection_agent_grant",
    description:
      "Grant or revoke access to one published app version for a dedicated agent credential for at most 24 hours. " +
      intentNote +
      " " +
      stepUpNote,
    annotations: destructive,
    input: { command: grantCommand, step_up_token: stepUpToken },
    request: ({ command, step_up_token }) => ({
      path: "/app/collections/grants",
      method: "POST",
      json: command,
      stepUpToken: step_up_token,
    }),
  })
  registerApiTool(server, {
    name: "collection_history_exception",
    description:
      "Issue one exceptional read of the latest 20 revisions of one record to another person for up to 15 minutes, use it once, revoke it or review it. " +
      intentNote +
      " " +
      stepUpNote,
    annotations: destructive,
    input: { command: historyException, step_up_token: stepUpToken },
    request: ({ command, step_up_token }) => ({
      path: "/app/collections/exceptions",
      method: "POST",
      json: command,
      stepUpToken: step_up_token,
    }),
  })
}
