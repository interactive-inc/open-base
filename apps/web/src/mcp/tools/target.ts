import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { targetInputSchema } from "@/api/http/commerce/target-input"
import { targetProbabilityInputSchema } from "@/api/http/commerce/target-probability-input"
import { targetSnapshotInputSchema } from "@/api/http/commerce/target-snapshot-input"

const page = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 営業目標、期間の確度、見込みの写しと達成の見通し。閲覧の範囲に入る目標だけを扱う。 */
export function registerTargetTools(server: McpServer) {
  server.tool(
    "target_records",
    "List sales targets for a period with their scope (company, organization or employee), amount in whole yen, owner, linked company objective and viewers. Only targets the caller may see are returned: the registrant, the owner, explicitly named viewers, and the employee of an employee target. Set active_on to list targets whose period contains that date, scope, organization_id or employee_id to narrow, and history with an ID to read every version.",
    {
      ...page,
      scope: z.enum(["company", "organization", "employee"]).optional(),
      organization_id: z.uuid().lowercase().optional(),
      employee_id: z.uuid().lowercase().optional(),
      active_on: z.iso.date().optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/targets", { query })),
  )
  server.tool(
    "target_save",
    "Register, amend or cancel a sales target only with explicit user intent. Expected revision 0 registers it and the caller becomes its registrant. Only the registrant or the current owner can change it, and scope and period never change after registration. Amounts are whole yen. The organization must exist today, and the employee, the owner and newly named viewers must be active employees. Targets are unpublished management information and per-person targets are personal information, so keep viewers narrow. A linked objective must be an active company objective the caller can see, at its latest revision. Cancelling keeps the content and is final. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: targetInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/targets", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "target_probability_records",
    "List the stage probabilities defined for each period. Rates are whole percentages for lead, qualified and negotiating opportunities. Set active_on to narrow to periods containing that date, and history with an ID to read every version.",
    { ...page, active_on: z.iso.date().optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/targets/probabilities", { query })),
  )
  server.tool(
    "target_probability_save",
    "Define or revise the stage probabilities of a period only with explicit user intent. A period has exactly one probability record and its dates never change; an outlook uses the record whose period equals the target's period. Rates are whole percentages from 0 to 100. Earlier snapshots keep the revision they used. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: targetProbabilityInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/targets/probabilities", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "target_outlook",
    "Show the attainment outlook of a company-wide sales target the caller may see. The forecast weights the yen amount of each open opportunity expected to close in the period by its stage probability, rounding down, and leaves out opportunities that already have a confirmed order. The actual sums the agreed totals of yen orders confirmed in the period and not cancelled. The result names the target and probability revisions, the time read and every opportunity and order revision used, and compares earlier snapshots with today's actual. Organization and employee targets have no outlook because opportunities and orders carry no owner. Requires opportunity and order read access.",
    { target_id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ target_id }) =>
      jsonResult(await apiRequest(`/commerce/targets/${segment(target_id)}/outlook`, {})),
  )
  server.tool(
    "target_snapshot_records",
    "List outlook snapshots of targets the caller may see. Each snapshot keeps the target, probability, opportunity and order revisions it was computed from and does not change when those records change later. Set target_id to narrow.",
    { ...page, target_id: z.uuid().lowercase().optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/targets/snapshots", { query })),
  )
  server.tool(
    "target_snapshot_save",
    "Take a snapshot of the current outlook of a company-wide target only with explicit user intent, to compare later with the actual. Only the registrant or current owner can take one, naming the target's latest revision. If the target, probability, opportunities or orders change before it is saved, the snapshot is rejected and can be retried. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: targetSnapshotInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/commerce/targets/snapshots", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "target_delete",
    "Delete a sales target with all its versions, including a cancelled one, together with its outlook snapshots. Anyone who can view the target and change targets can delete it; targets outside your view are not found. The same scope and period can then take a new target. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/commerce/targets/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "target_probability_delete",
    "Delete a period's stage probabilities with all their versions. Probabilities used by an outlook snapshot are refused: delete the snapshot first. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/commerce/targets/probabilities/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "target_snapshot_delete",
    "Delete an outlook snapshot. A snapshot has one version, so expected_revision is 1. Anyone who can view the target and change targets can delete it; others are not found. Use only with explicit user intent. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/commerce/targets/snapshots/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
