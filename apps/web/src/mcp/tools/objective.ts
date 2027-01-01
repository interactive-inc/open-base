import { objectiveInputSchema } from "@/api/http/goal/objective-input"
import { objectiveIndicatorInputSchema } from "@/api/http/goal/objective-indicator-input"
import { objectiveMeasurementInputSchema } from "@/api/http/goal/objective-measurement-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"

const page = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 会社と組織の目標、指標、実績値。閲覧の範囲に入る目標だけを扱い、個人の評価には反映しない。 */
export function registerObjectiveTools(server: McpServer) {
  server.tool(
    "objective_records",
    "List company and organization objectives for a period with their responsible organization, owner, parent objective and visibility. Only objectives the caller may see are returned: the registrant, the owner, explicitly named viewers, and, when the objective opts in, employees whose primary organization is the responsible one. Set active_on to list objectives whose period contains that date, organization_id or parent_id to narrow, and history with an ID to read every version.",
    {
      ...page,
      organization_id: z.uuid().lowercase().optional(),
      parent_id: z.uuid().lowercase().optional(),
      active_on: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/goal/objectives", { query })),
  )
  server.tool(
    "objective_save",
    "Register, amend, close or cancel a company or organization objective only with explicit user intent. Expected revision 0 registers it and the caller becomes its registrant. Only the registrant or the current owner can change it. The responsible organization must exist today and the owner and newly named viewers must be active employees. Visibility defaults to the registrant and owner only; unpublished management targets should stay narrow. A parent must be an active objective the caller can see, at its latest revision, and only organization objectives can have one. Closing and cancelling keep the content and are final; to remove an objective entirely use objective_delete. The reason is optional. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: objectiveInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/goal/objectives", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "objective_indicator_records",
    "List indicators of objectives the caller may see, with their definition, unit, measurement method, decimal scale and target. Values are decimal strings with exactly scale digits after the point. Set objective_id to narrow, and history with an ID to read every version of a definition.",
    { ...page, objective_id: z.uuid().lowercase().optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/goal/objectives/indicators", { query })),
  )
  server.tool(
    "objective_indicator_save",
    "Define, revise or retire an indicator of an active objective only with explicit user intent. Only the objective's registrant or current owner can do this. Write the target as a decimal string with exactly scale digits after the point, never as a floating-point number. A revision keeps earlier measurements tied to the definition they were recorded with. Retiring keeps the content and is final; to remove an indicator entirely use objective_indicator_delete. The reason is optional. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: objectiveIndicatorInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/goal/objectives/indicators", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "objective_measurement_records",
    "List measured values of indicators of objectives the caller may see. Each version shows who recorded it, its evidence and source, and the indicator definition at the revision it was recorded against. Filter by objective_id or indicator_id, and by measured date with from and to. With summary=true, pass only indicator_id and optional date bounds to aggregate current non-void values by definition revision, with sum, average and percentages of target.",
    {
      ...page,
      objective_id: z.uuid().lowercase().optional(),
      indicator_id: z.uuid().lowercase().optional(),
      summary: z.literal(true).optional(),
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/goal/objectives/measurements", { query })),
  )
  server.tool(
    "objective_measurement_save",
    "Record, correct or void a measured value of an indicator only with explicit user intent. The objective must be active and visible to the caller. Expected revision 0 records against the latest indicator revision; corrections and voids keep that revision. Write the value as a decimal string with exactly the indicator's scale digits after the point, dated no later than today, with a reference to the evidence. For a value taken from another system, set source to import with its origin and retrieval time. Voiding is final; to remove a value entirely use objective_measurement_delete. The reason is optional. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      record: objectiveMeasurementInputSchema,
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/goal/objectives/measurements", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "objective_delete",
    "Delete a company or organization objective with all its versions only with explicit user intent, including a closed or cancelled one. Anyone who can view the objective and change objectives can delete it. An objective that is still the parent of another objective, has indicators or measurements, or is referenced by a client project or a sales target is refused: delete or re-point those first. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/goal/objectives/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "objective_indicator_delete",
    "Delete an indicator with all its versions only with explicit user intent, including a retired one. Anyone who can view the objective and change objectives can delete it. An indicator that still has measured values is refused: delete those first. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/goal/objectives/indicators/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "objective_measurement_delete",
    "Delete a measured value with all its versions only with explicit user intent, including a voided one. Anyone who can view the objective and record measurements can delete it. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/goal/objectives/measurements/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
