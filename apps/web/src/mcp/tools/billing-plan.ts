import { billingPlanInputSchema } from "@/api/http/accounting/billing-plan-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/accounting/billing-plans"

/** 請求の予定。いつ、いくら請求するかと、請求したことを記録する。請求書は作らない。 */
export function registerBillingPlanTools(server: McpServer) {
  server.tool(
    "list_billing_plans",
    "List billing plans: when and how much to bill a counterparty for one order, project or contract (basis), or for no record (basis null). Each plan has total_minor in the smallest unit of the currency, price_basis (exclusive or inclusive of tax) and numbered lines with billing_on, due_on, amount_minor and status (planned, billed or cancelled). billed_minor is what has been billed, unscheduled_minor what no line covers yet, and fully_billed is true once the whole total has been billed. basis_id finds the plan of an order, project or contract by its ID. Set view to unbilled with history off for one row per pending installment ordered by billing_on (missing dates last), with its billing_plan reference for an invoice. billing_by finds plans with a planned line to bill on or before that day; lines without a date never match. search matches the plan name and the counterparty name. These are plans, not invoices: use list_invoices for issued invoices. Reads record the IDs and revisions in the audit, never amounts, names or search words.",
    {
      id: z.uuid().lowercase().optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      basis_id: z.uuid().lowercase().optional(),
      view: z.literal("unbilled").optional(),
      billing_by: z.iso.date().optional(),
      search: z.string().trim().min(1).max(200).optional(),
      history: z.boolean().optional(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(root, { query })),
  )
  server.tool(
    "save_billing_plan",
    "Plan, revise, or mark as billed the amounts to bill a counterparty only with explicit user intent. Always send the whole record; change.type says what this version does. planned (expected_revision 0) starts a plan and may already contain billed lines of a deal in progress. revised changes the name, the total, dates, amounts and cancellations of lines that are not billed, and adds lines; a line is never removed, cancel it instead. billed only moves planned lines to billed, each with billed_on (not after today) and optionally reference, the invoice number. reopened only moves billed lines back to planned, for an invoice that was voided; until then a billed line never changes. Lines that are not cancelled never add up to more than total_minor. The basis and the counterparty are fixed from the first version, and one order, project or contract has at most one plan, counting a plan whose lines are all cancelled: add lines to that plan instead of starting another. The order, project or contract must be with the same counterparty. Copy the counterparty revision and name from a fresh counterparty read when planning or changing them. Use null for a date that is not decided. reason tells why this version was added and is always required. Keep invoice_id intact on linked billed lines. Only save_invoice can set the link on issue and reopen the line on void. This never creates or sends an invoice, posts a journal entry or moves money. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: billingPlanInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(root, { method: "POST", json: record, idempotencyKey: idempotency_key }),
      ),
  )
}
