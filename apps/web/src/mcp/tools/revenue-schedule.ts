import { revenueScheduleInputSchema } from "@/api/http/accounting/revenue-schedule-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/accounting/revenue-schedules"
const month = z.string().regex(/^(19|2\d)\d{2}-(0[1-9]|1[0-2])$/)

/** 月ごとの売上の予定と計上。どの月に、いくら売上にするかと、計上したことを記録する。仕訳は作らない。 */
export function registerRevenueScheduleTools(server: McpServer) {
  server.tool(
    "list_revenue_schedules",
    "List revenue schedules: how much of one deal becomes revenue in each month, for one order line, project or contract (basis), or for no record (basis null). Each schedule has total_minor in the smallest unit of the currency, price_basis (exclusive or inclusive of tax) and one line per month (YYYY-MM) with amount_minor, status (planned or recorded) and recorded_on. recorded_minor is what has been recorded and unscheduled_minor what no month covers yet. basis_id finds the schedules of an order (every line of it), project or contract by its ID. from, to (months, both included) and status must all match the same month of a schedule. search matches the schedule name and the counterparty name. These are management records, not the books: use get_account_ledger for posted revenue. Reads record the IDs and revisions in the audit, never amounts, names or search words.",
    {
      id: z.uuid().lowercase().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      basis_id: z.uuid().lowercase().optional(),
      from: month.optional(),
      to: month.optional(),
      status: z.enum(["planned", "recorded"]).optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "get_revenue_schedule_totals",
    "Add up the latest revision of every revenue schedule by month, currency and price_basis (exclusive or inclusive of tax), from one month to another, both included. planned_minor is what is planned and not recorded yet, recorded_minor what has been recorded. Amounts of different currencies or tax bases are never added together, and months without a line are left out. Set counterparty_id to count one counterparty only. The audit keeps the IDs and revisions that were counted, never the amounts. For one company-wide month with tax-exclusive JPY books, reconcile=journal compares recorded revenue with the income statement. Requires journal:read. No currency or tax conversion.",
    {
      from: month,
      to: month,
      counterparty_id: z.uuid().lowercase().optional(),
      reconcile: z.literal("journal").optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/totals`, { query })),
  )
  server.tool(
    "save_revenue_schedule",
    "Plan, revise, or record the revenue of one deal month by month only with explicit user intent. Always send the whole record; change.type says what this version does. planned (expected_revision 0) starts a schedule and may already contain recorded months of a deal in progress. revised changes the name, the total and the months that are not recorded, and adds or removes such months. recorded only moves planned months to recorded, each with recorded_on (not before the month starts, not after today). reopened only moves recorded months back to planned; until then a recorded month never changes. To reduce revenue already recorded, add a later month with a negative amount and lower the total instead. One line per month, and the months never add up to more than total_minor or to less than 0. Split the amount yourself: no proration or rounding is applied. The basis and the counterparty are fixed from the first version. One order line, project or contract has at most one schedule, and an order line and a project that took it over cannot both hold revenue: to move it to the other, first lower the total of the one that holds it to 0. Copy the counterparty revision and name from a fresh counterparty read when planning or changing them. reason tells why this version was added and is always required. When journal integration is configured, recording creates a balanced draft for each nonzero tax-exclusive JPY month. Reopening discards its unposted draft or creates a reversal to approve. This never posts a journal entry or creates an invoice. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: revenueScheduleInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
