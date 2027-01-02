import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { jsonResult } from "@/mcp/lib/json-result"
import { toolAnnotations } from "@/mcp/lib/tool-annotations"
import { apiRequest } from "@/mcp/lib/api-request"
import { stepUpToken } from "@/mcp/lib/step-up-token"
import { journalAccountInputSchema } from "@/api/http/accounting/journal-account-input"
import { journalEntryInputSchema } from "@/api/http/accounting/journal-entry-input"
import { journalPeriodInputSchema } from "@/api/http/accounting/journal-period-input"

const catalogQuery = {
  id: z.uuid().lowercase().optional(),
  search: z.string().trim().min(1).max(200).optional(),
  history: z.boolean().optional(),
  offset: z.number().int().min(0).optional(),
  limit: z.number().int().min(1).max(100).optional(),
}
const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)

/** 勘定科目、仕訳、元帳、試算表と締め。計上と締めは承認を受けてから確定し、このツールは承認しない。 */
export function registerJournalTools(server: McpServer) {
  server.tool(
    "list_journal_accounts",
    "List the chart of accounts your company defined: code, name, category, validity and sub-accounts. Search by code. Set history with an ID to inspect revisions.",
    catalogQuery,
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/journals/accounts", { query })),
  )
  server.tool(
    "save_journal_account",
    "Register, update or void an account in the chart of accounts only with explicit user intent. Code and category never change; sub-accounts can be added but not removed. Accounts used by posted lines cannot be voided. Expected revision 0 registers an account. Retry with the same body and key.",
    { idempotency_key: z.uuid().lowercase(), record: journalAccountInputSchema },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record }) =>
      jsonResult(
        await apiRequest("/accounting/journals/accounts", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
        }),
      ),
  )
  server.tool(
    "list_journal_entries",
    "Search journal entries by entry date range, amount range (debit total in yen), counterparty ID, status, or description and source record ID. Drafts include the approval_payload to submit as an application request; posted entries include their posting number and corrections. get_record_attachment_url gives the URL that saves a piece of evidence.",
    {
      ...catalogQuery,
      from: z.iso.date().optional(),
      to: z.iso.date().optional(),
      min_amount: z.number().int().min(0).optional(),
      max_amount: z.number().int().min(0).optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      status: z.enum(["draft", "posted", "discarded"]).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/journals/entries", { query })),
  )
  server.tool(
    "list_journal_approval_lines",
    "Read only the lines for an exact journal posting application you can decide or have decided. Use journal_record_id and journal_record_revision from its payload. The read is audited.",
    {
      journal_record_id: z.uuid().lowercase(),
      journal_record_revision: z.number().int().positive().max(2147483647),
      application_number: z.number().int().positive().max(2147483647),
    },
    toolAnnotations.readOnly,
    async ({ journal_record_id, journal_record_revision, application_number }) =>
      jsonResult(
        await apiRequest(
          `/accounting/journals/entries/${journal_record_id}/revisions/${journal_record_revision}/approval-lines`,
          {
            query: { application_number },
          },
        ),
      ),
  )
  server.tool(
    "save_journal_entry",
    "Optionally assign the entire draft to one organization_id active on the entry date. Draft, revise, post or discard a journal entry only with explicit user intent. A line may name the project_id it belongs to and an organization_id that differs from the entry; then debits must equal credits within each department too. Debits must equal credits in integer yen. Lines with a tax category get their tax calculated by the consumption tax rules, and tax lines must match it. Post only a draft revision another person approved, with its application number; this tool cannot approve. The approval must be requested by the person who recorded the latest draft revision (prepared_by): first add a revised revision to a draft created from another person's record, or posting fails with journal_applicant_not_preparer. Entries in a closed period cannot be posted. Correct a posted entry with a reversal (same lines with sides swapped) and a replacement. Posting a reversal needs a step-up token from `base step-up`. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      record: journalEntryInputSchema,
      step_up_token: stepUpToken.optional(),
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record, step_up_token }) =>
      jsonResult(
        await apiRequest("/accounting/journals/entries", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
          stepUpToken: step_up_token,
        }),
      ),
  )
  server.tool(
    "get_account_ledger",
    "Show the general ledger of one account, or a sub-ledger with a sub-account code or counterparty ID, for a date range: opening balance, posted lines with running balance, and closing balance.",
    {
      account_code: code,
      sub_account_code: code.optional(),
      counterparty_id: z.uuid().lowercase().optional(),
      from: z.iso.date(),
      to: z.iso.date(),
      offset: z.number().int().min(0).optional(),
      limit: z.number().int().min(1).max(100).optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/journals/ledgers", { query })),
  )
  server.tool(
    "get_trial_balance",
    "Show the trial balance of posted entries for a date range: opening, debit, credit and closing per account, and whether debits equal credits. Filter by exact organization_id (of the line, or of the entry when the line has none) or set tax_groups to 1 for posted tax totals by debit/credit, category and rate. Transfers require company-wide figures. Set statements to 1 for the balance sheet and profit and loss, or transfer_to to the equity account code for a fiscal period transfer proposal. Add a fresh id and use save_journal_entry with explicit user intent for a draft. Posting requires independent approval before closing the final month.",
    {
      from: z.iso.date(),
      to: z.iso.date(),
      organization_id: z.uuid().lowercase().optional(),
      tax_groups: z.literal("1").optional(),
      statements: z.literal("1").optional(),
      transfer_to: z
        .string()
        .regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
        .optional(),
    },
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/journals/trial-balances", { query })),
  )
  server.tool(
    "list_accounting_periods",
    "List month and fiscal-year closing periods with their status and the approval_payload of a pending close or reopen request.",
    catalogQuery,
    toolAnnotations.readOnly,
    async (query) => jsonResult(await apiRequest("/accounting/journals/periods", { query })),
  )
  server.tool(
    "save_accounting_period",
    "Request, confirm or withdraw closing or reopening a month or fiscal year only with explicit user intent. A fiscal year closes after all its months; a month in a closed fiscal year cannot reopen. Confirm only with the application number another person approved; this tool cannot approve. Confirming needs a step-up token from `base step-up`. Retry with the same body and key.",
    {
      idempotency_key: z.uuid().lowercase(),
      record: journalPeriodInputSchema,
      step_up_token: stepUpToken.optional(),
    },
    { ...toolAnnotations.write, idempotentHint: true },
    async ({ idempotency_key, record, step_up_token }) =>
      jsonResult(
        await apiRequest("/accounting/journals/periods", {
          method: "POST",
          json: record,
          idempotencyKey: idempotency_key,
          stepUpToken: step_up_token,
        }),
      ),
  )
}
