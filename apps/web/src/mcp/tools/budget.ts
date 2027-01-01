import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { segment } from "@/mcp/lib/segment"
import { apiRequest } from "@/mcp/lib/api-request"
import { budgetInputSchema } from "@/api/http/accounting/budget-input"

/** 予算の版と、確定した予算と締めた月の仕訳の実績との差。確定は承認を受けてから記録し、このツールは承認しない。 */
export function registerBudgetTools(server: McpServer) {
  server.tool(
    "list_budgets",
    "List budgets with their fiscal year, scope (company or organization unit), lines per journal account and month in whole yen, status and the last confirmed revision. Drafts include the approval_payload to submit as an application request. Set month to list budgets whose fiscal year contains it, status, scope or organization_id to narrow, search to match the title, and history with an ID to read every version. Budgets are unpublished management information.",
    {
      id: z.uuid().lowercase().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
      status: z.enum(["draft", "confirmed", "cancelled"]).optional(),
      scope: z.enum(["company", "organization"]).optional(),
      organization_id: z.uuid().lowercase().optional(),
      month: z
        .string()
        .regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)
        .optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/budgets", { query })),
  )
  server.tool(
    "save_budget",
    "Draft, confirm or cancel a budget only with explicit user intent. Expected revision 0 drafts it; the fiscal year (1 to 12 months) and scope never change, and one budget per scope may cover a month. Lines name an active journal account ID, a month in the fiscal year and a whole-yen amount, one line per account and month; the caller needs journal read access. Confirm only a draft revision another person approved, with its application number; this tool cannot approve. Confirming an organization budget fixes that unit's version for the day. An amendment adds a draft to a confirmed budget and the earlier confirmed revision stays in effect until the amendment is confirmed. Only a budget never confirmed can be cancelled, and cancelling is final; to remove such a budget entirely use delete_budget. The reason is optional for drafts and cancellations of a budget never confirmed, and required to confirm and for an amendment draft. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: budgetInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/budgets", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "delete_budget",
    "Delete a budget that was never confirmed, including a cancelled draft, with all its versions only with explicit user intent. A budget with any confirmed revision is refused and stays as recorded. An application request already submitted for a deleted draft stays in the approvals and cannot confirm it. Pass the revision from a fresh read as expected_revision; after a 409 read again. A retry after success returns 404. The deletion is kept in the audit log.",
    { id: z.uuid().lowercase(), expected_revision: z.number().int().positive().max(2147483647) },
    toolAnnotations.destructive,
    async ({ id, expected_revision }) =>
      jsonResult(
        await apiRequest(`/accounting/budgets/${segment(id)}`, {
          method: "DELETE",
          query: { expected_revision },
        }),
      ),
  )
  server.tool(
    "get_budget_variance",
    "Compare a confirmed company-wide budget with the actuals of posted journal entries for each account and month. Only closed months have an actual, which is the month's movement on the account's normal side (debit minus credit for assets and expenses, credit minus debit for the others); open months show null. Variance is actual minus budget, and the totals add closed months only. The result names the budget revision and application number, the journal date range, the closed months, the last posting number and the time read. Omit revision to use the last confirmed revision. Organization budgets count only entries assigned to that exact organization_id. Unassigned entries are excluded. Set descendants_on to an explicit date to include child units active under that organization on the given date for all months. Set compare_revision to compare planned amounts against another confirmed revision of the same budget. No match for the budget accounts and months returns budget_actuals_unattributed. Requires journal read access.",
    {
      budget_id: z.uuid().lowercase(),
      descendants_on: z.iso.date().optional(),
      compare_revision: z.number().int().positive().max(2147483647).optional(),
      revision: z.number().int().min(1).optional(),
    },
    toolAnnotations.readOnly,
    async ({ budget_id, ...query }) =>
      jsonResult(
        await apiRequest(`/accounting/budgets/${segment(budget_id)}/variance`, {
          query,
        }),
      ),
  )
}
