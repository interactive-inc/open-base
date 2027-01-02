import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"
import { accidentInputSchema } from "@/api/http/safety/accident-input"
import { accidentReportInputSchema } from "@/api/http/safety/accident-report-input"

/** 労働災害の記録と、労働者死傷病報告を出した記録。報告そのものは出さない。 */
export function registerAccidentTools(server: McpServer) {
  server.tool(
    "list_work_accidents",
    "List work accidents with report_due, guidance on how the report to the authority is filed for the recorded outcome. The guidance is not a legal judgment. Filter by employee_id. Treat the records as sensitive. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/accidents", { query })),
  )
  server.tool(
    "save_work_accident",
    "Record a work accident only with explicit user intent. Write only the facts the user gives, and never write the name or body part of an injury or illness; keep those in the original document. recorded_on is the company date of today. Expected revision 0 records it with a null reason; later versions need a reason. Set status to voided to withdraw a mistaken record; versions are never deleted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: accidentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/accidents", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_work_accident_reports",
    "List the records of reports already filed with the authority. Filter by accident_id. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      accident_id: z.uuid().lowercase().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/safety/accidents/reports", { query })),
  )
  server.tool(
    "save_work_accident_report",
    "Record that a report of work accidents was filed with the authority, only with explicit user intent. This tool does not file the report. A without_delay report names one accident; a quarterly report names accidents of the same quarter. recorded_on is the company date of today. Expected revision 0 records it with a null reason; later versions need a reason. Set status to voided to withdraw a mistaken record; versions are never deleted. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: accidentReportInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/safety/accidents/reports", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
