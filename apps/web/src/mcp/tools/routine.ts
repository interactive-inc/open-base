import { heartbeatInput } from "@/api/http/work/routine-heartbeat-input"
import { heartbeatQuery } from "@/api/http/work/routine-heartbeat-query"
import { statisticsQuery } from "@/api/http/work/routine-statistics-query"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-request"
import { definitionInput } from "@/api/http/work/routine-definition-input"
import { definitionQuery } from "@/api/http/work/routine-definition-query"
import { executionQuery } from "@/api/http/work/routine-run-query"
import { executionInput } from "@/api/http/work/routine-run-input"

const workSlug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)

export function registerRoutineTools(server: McpServer) {
  server.tool(
    "report_agent_heartbeat",
    "Report the current assigned agent instance with explicit user intent using its machine credential. Use a new instance ID for each start and increase sequence with every new observation. Retry the same observation unchanged.",
    { report: heartbeatInput },
    async ({ report }) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            await apiRequest("/work/routines/heartbeats", { method: "POST", json: report }),
          ),
        },
      ],
    }),
  )
  server.tool(
    "list_agent_heartbeats",
    "List monitored work definitions, their owner, latest response per instance and applied configuration. A missing response is unknown. Liveness does not grant permission to execute work.",
    heartbeatQuery.shape,
    { readOnlyHint: true, destructiveHint: false },
    async (query) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(await apiRequest("/work/routines/heartbeats", { query })),
        },
      ],
    }),
  )
  server.tool(
    "get_work_run_statistics",
    "Count succeeded, failed and review-required work runs by reporter and definition after corrections. Specify the inclusive start and exclusive end in UTC with milliseconds.",
    statisticsQuery.shape,
    { readOnlyHint: true, destructiveHint: false },
    async (query) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(await apiRequest("/work/routines/statistics", { query })),
        },
      ],
    }),
  )
  server.tool(
    "record_work_run",
    "Report a work execution through the current account. Mark AI assistance and the trigger as reported facts. Reuse the same execution ID for retries.",
    { execution: executionInput },
    async ({ execution }) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            await apiRequest("/work/routines/runs", {
              method: "POST",
              json: execution,
            }),
          ),
        },
      ],
    }),
  )
  server.tool(
    "list_work_definitions",
    "List registered work definitions and assigned agents.",
    definitionQuery.shape,
    async (query) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(await apiRequest("/work/routines/definitions", { query })),
        },
      ],
    }),
  )
  server.tool(
    "save_work_definition",
    "Register, revise, or retire a work definition with explicit user intent. Use expected revision 0 for registration.",
    { definition: definitionInput },
    async ({ definition }) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            await apiRequest("/work/routines/definitions", { method: "POST", json: definition }),
          ),
        },
      ],
    }),
  )
  server.tool(
    "list_work_runs",
    "List reported agent executions by work slug, agent, tag, time, or reference.",
    executionQuery.shape,
    async (query) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(await apiRequest("/work/routines/runs", { query })),
        },
      ],
    }),
  )
  server.registerTool(
    "delete_work_definition",
    {
      description:
        "Delete a work definition with all its revisions. A definition with recorded runs is refused unless with_runs is true, which deletes its runs too; otherwise retire it. Requires explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again.",
      inputSchema: {
        slug: workSlug,
        expected_revision: z.number().int().positive().max(2147483647),
        with_runs: z.boolean().optional(),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async ({ slug, expected_revision, with_runs }) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            await apiRequest(`/work/routines/definitions/${encodeURIComponent(slug)}`, {
              method: "DELETE",
              query: { expected_revision, ...(with_runs ? { with_runs: "true" } : {}) },
            }),
          ),
        },
      ],
    }),
  )
  server.registerTool(
    "replace_work_definition",
    {
      description:
        "Replace one work definition with another and delete the replaced one. Every run of slug moves to the latest revision of target_slug, keeping the reported slug and revision in each run, and then slug is deleted with all its revisions. Refused when both are the same, or the target is missing or retired. Requires explicit user intent. Pass the revisions from a fresh read as expected_revision and target_expected_revision; after a 409 read again.",
      inputSchema: {
        slug: workSlug,
        expected_revision: z.number().int().positive().max(2147483647),
        target_slug: workSlug,
        target_expected_revision: z.number().int().positive().max(2147483647),
      },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async ({ slug, ...json }) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            await apiRequest(`/work/routines/definitions/${encodeURIComponent(slug)}/replacement`, {
              method: "POST",
              json,
            }),
          ),
        },
      ],
    }),
  )
  server.registerTool(
    "delete_work_run",
    {
      description:
        "Delete one reported execution, whoever reported it, identified by its ID and reporter_account_id from list_work_runs. A run that a later run corrects is refused; delete the correction first. Requires explicit user intent.",
      inputSchema: { run_id: z.uuid().lowercase(), reporter_account_id: z.uuid().lowercase() },
      annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    },
    async ({ run_id, reporter_account_id }) => ({
      content: [
        {
          type: "text" as const,
          text: JSON.stringify(
            await apiRequest(`/work/routines/runs/${encodeURIComponent(run_id)}`, {
              method: "DELETE",
              query: { reporter_account_id },
            }),
          ),
        },
      ],
    }),
  )
}
