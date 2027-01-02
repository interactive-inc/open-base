import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { licenseInputSchema } from "@/api/http/asset/license-input"
import { licenseAssignmentInputSchema } from "@/api/http/asset/license-assignment-input"

/** ソフトウェアの契約と割当。外部のサービスのアカウントは作らず止めない。 */
export function registerLicenseTools(server: McpServer) {
  server.tool(
    "list_software_licenses",
    "List software and service subscriptions with their seats, unit, renewal date, owner and the number of seats currently assigned. Set review_on to return available seats now and the owner’s active or inactive employment on that day. Set renews_by to list subscriptions not yet ended whose renewal date is on or before that date. Set history with an ID to read every version.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      review_on: z.iso.date().optional(),
      renews_by: z.iso.date().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/asset/licenses", { query })),
  )
  server.tool(
    "save_software_license",
    "Register, amend or end a software subscription only with explicit user intent. Expected revision 0 registers it. The owner must be an active employee. A referenced contract must be active today with the given counterparty. Seats cannot go below the seats currently assigned, and a subscription can only be ended after every assignment is revoked. Ending is final; to remove a subscription entirely use delete_software_license. The reason is optional. This tool never creates or disables accounts in the external service. verification says how this version was checked against its source: evidence (registry, document, self_reported, website, business_card or other) and checked_on, never after today. Send it only when a person actually checked this content; omit it otherwise. It is never carried over from the previous version, and null in a list means not checked. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: licenseInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/asset/licenses", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_license_assignments",
    "List seat assignments of subscriptions to employees. Filter by license_id or employee_id, and set active to list only assignments not yet revoked. Each unrevoked assignment shows holder_employment, active or inactive on as_of (default today), so assignments of employees who left, are on leave, or are scheduled to be by that date can be found. Inactive assignments are never revoked automatically.",
    {
      id: z.uuid().lowercase().optional(),
      license_id: z.uuid().lowercase().optional(),
      employee_id: z
        .string()
        .regex(/^\S{1,128}$/)
        .optional(),
      active: z.boolean().optional(),
      as_of: z.iso.date().optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/asset/licenses/assignments", { query })),
  )
  server.tool(
    "save_license_assignment",
    "Assign a seat of an active subscription to an active employee, or revoke an assignment, only with explicit user intent. Expected revision 0 assigns, with an assignment date not after today; expected revision 1 revokes with the revocation date, keeping the assignment unchanged. For an external service verify it was disabled and include the ticket or confirmation ID in revocation_reference when revoking. To remove a mistaken assignment entirely use delete_license_assignment. The reason is optional. Assignments beyond the seats or a second unrevoked assignment for the same employee are rejected. This tool never creates or disables accounts in the external service. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: licenseAssignmentInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/asset/licenses/assignments", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_software_license",
    "Delete a software subscription with all its versions only with explicit user intent, including an ended one. A subscription that any assignment, revoked or not, still refers to is refused: delete those assignments first. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. This tool never touches accounts in the external service.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/asset/licenses/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "delete_license_assignment",
    "Delete a seat assignment with all its versions only with explicit user intent, including a revoked one. Deleting an unrevoked assignment frees its seat. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. This tool never touches accounts in the external service.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/asset/licenses/assignments/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
}
