import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { targetInputSchema } from "@/api/http/commerce/target-input"
import { targetSnapshotInputSchema } from "@/api/http/commerce/target-snapshot-input"

const page = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

/** 営業目標、見込みの写しと達成の見通し。閲覧の範囲に入る目標だけを扱う。 */
export function registerTargetTools(server: McpServer) {
  server.tool(
    "list_sales_targets",
    "List sales targets for a period with their scope (company, organization or employee), amount in whole yen, owner, linked company objective and viewers. Only targets the caller may see are returned: the registrant, the owner, explicitly named viewers, and the employee of an employee target. Set active_on to list targets whose period contains that date, scope, organization_id or employee_id to narrow, and history with an ID to read every version.",
    {
      ...page,
      scope: z.enum(["company", "organization", "employee"]).optional(),
      organization_id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      active_on: z.iso.date().optional(),
      allocation_ids: z
        .string()
        .max(3700)
        .optional()
        .describe(
          "Compare a company target (id) with an explicit comma-separated list of organization or employee targets for the same period. Omit other filters. Returns the balance and an equal split in this order, without changing any targets.",
        ),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/targets", { query })),
  )
  server.tool(
    "save_sales_target",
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
    "get_sales_target_outlook",
    "Show the attainment outlook of a sales target the caller may see. It counts the opportunities whose close_on falls in the period: the actual sums the yen amounts of those in a won stage, and the forecast weights the amount of each open one by the probability of its stage (see list_opportunity_stages), rounding down. An employee target counts the opportunities that employee owns, an organization target those of the department and of every department below it today, and a company target all of them, including those without an owner or department. An opportunity without an amount counts as 0 and is reported in unpriced_count. Orders are not read, so correct the opportunity's amount when a confirmed order's total differs. The result names the target revision, the time read and every opportunity revision counted, and compares earlier snapshots with today's actual. Requires opportunity read access.",
    { target_id: z.uuid().lowercase() },
    toolAnnotations.readOnly,
    async ({ target_id }) =>
      jsonResult(await apiRequest(`/commerce/targets/${segment(target_id)}/outlook`, {})),
  )
  server.tool(
    "list_sales_target_snapshots",
    "List outlook snapshots of targets the caller may see. Each snapshot keeps the target and opportunity revisions and the stage probabilities it was computed from and does not change when those records change later. The list gives totals only; set id to read one snapshot with every opportunity it counted, which requires opportunity read access. In old snapshots whose actual was summed from orders, the lines of the actual have a null revision and close_on. Set target_id to narrow.",
    { ...page, target_id: z.uuid().lowercase().optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/commerce/targets/snapshots", { query })),
  )
  server.tool(
    "save_sales_target_snapshot",
    "Take a snapshot of the current outlook of a target only with explicit user intent, to compare later with the actual. Only the registrant or current owner can take one, naming the target's latest revision. If the target changes before it is saved, the snapshot is rejected and can be retried. There is no limit on the number of opportunities, but a snapshot too large for one record is refused with record_too_large. Requires opportunity read access. Retry with the same body and key.",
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
    "delete_sales_target",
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
    "delete_sales_target_snapshot",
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
