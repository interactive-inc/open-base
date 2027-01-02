import { cashAccountInputSchema } from "@/api/http/accounting/cash-account-input"
import { cashBalanceInputSchema } from "@/api/http/accounting/cash-balance-input"
import { cashMovementInputSchema } from "@/api/http/accounting/cash-movement-input"
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { jsonResult } from "@/mcp/lib/json-result"
import { apiRequest } from "@/mcp/lib/api-request"

const root = "/accounting/cash"
const idempotency_key = z.uuid().lowercase()

const page = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}

const range = {
  account_id: z.uuid().lowercase().optional(),
  from: z.iso.date().optional(),
  to: z.iso.date().optional(),
  status: z.enum(["recorded", "voided"]).optional(),
}

/** 自社の口座、確かめた残高、入出金と、資金の見通し。銀行へはつながず、送金もしない。 */
export function registerCashTools(server: McpServer) {
  server.tool(
    "list_cash_accounts",
    "List where the company keeps its own money: bank accounts, cash on hand and e-money. Only the last four digits of a number are held. search matches part of the name. This does not include balances; use list_cash_balances or get_cash_forecast. For accounts of counterparties use list_bank_accounts.",
    { ...page, status: z.enum(["active", "closed"]).optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/accounts`, { query })),
  )
  server.tool(
    "list_cash_balances",
    "List balances a person confirmed for the end of a day, with how and when each was checked. These are past confirmations, never the current bank balance. from and to (both included) filter by balance_on; search matches an account ID.",
    { ...page, ...range },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/balances`, { query })),
  )
  server.tool(
    "list_cash_movements",
    "List money that moved in (positive amount_minor) or out (negative) of the company's accounts. from and to (both included) filter by moved_on, payment_request_id finds what was paid for a payment request, and search matches part of the description.",
    { ...page, ...range, payment_request_id: z.uuid().lowercase().optional() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/movements`, { query })),
  )
  server.tool(
    "get_cash_reconciliation",
    "Compare each pair of neighbouring balances of one account with the movements recorded between them. difference_minor is what the movements do not explain: a missing or wrong record. status review means the difference is not 0. Nothing is corrected.",
    { account_id: z.uuid().lowercase(), from: z.iso.date(), to: z.iso.date() },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/reconciliations`, { query })),
  )
  server.tool(
    "get_cash_forecast",
    "Project cash until a day from the last confirmed balances, later movements, unpaid invoices and approved payment requests by due date. Overdue payments count as paid today and overdue invoices are not counted; both are returned in overdue. Always tell the user oldest_balance_on, sources and not_counted with the result: payroll, taxes, loans and work not yet invoiced or requested are never included, and a source marked not_readable was left out. closing_minor is null when no balance was ever confirmed. This is a calculation, not a promise that money is available.",
    {
      until: z.iso.date(),
      currency: z
        .string()
        .regex(/^[A-Z]{3}$/)
        .optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest(`${root}/forecast`, { query })),
  )
  server.tool(
    "save_cash_account",
    "Register, correct or close one of the company's own accounts only with explicit user intent. Never ask for or send a full account number: number_last4 takes four digits only. bank is null for kind cash and required otherwise. kind and currency never change after the first version. closed accounts take no new balances or movements and leave the forecast. Retry with the same body and key.",
    { idempotency_key, record: cashAccountInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/accounts`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "save_cash_balance",
    "Record, correct or void a balance only with explicit user intent, and only when the user has actually checked it on a bank statement, a bank screen or the cash itself. Never estimate one. balance_on is the day whose end the amount describes, verification says how and when it was checked and cannot be earlier than that day. One balance per account and day. The account and day never change; void a wrong one and record another. Retry with the same body and key.",
    { idempotency_key, record: cashBalanceInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/balances`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "save_cash_movement",
    "Record, correct or void money that already moved, only with explicit user intent. This never sends money. Use a negative amount_minor for a payment. Set payment_request_id when the payment settles an approved payment request, so that the forecast stops counting it; its payments cannot exceed the approved amount and must use the same currency. Retry with the same body and key.",
    { idempotency_key, record: cashMovementInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest(`${root}/movements`, {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
}
