import { stepUp, type ToolCase } from "@/mcp/tests/support/tool-cases"

const account = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  code: "100",
  name: "Cash",
  category: "asset",
  valid_from: "2027-04-01",
  valid_until: null,
  sub_accounts: [],
  status: "active",
  change: { type: "registered" },
  reason: "Register",
}
const line = (side: string, code: string) => ({
  side,
  account_code: code,
  sub_account_code: null,
  amount_minor: 1000,
  role: "amount",
  tax: null,
  memo: null,
})
const entry = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  entry_date: "2027-04-10",
  description: "Sale",
  counterparty: null,
  lines: [line("debit", "100"), line("credit", "400")],
  tax: null,
  source: null,
  corrects: null,
  evidence: [],
  status: "posted",
  change: { type: "posted", application_number: 7 },
  reason: "Approved",
}
const period = {
  id: crypto.randomUUID(),
  expected_revision: 1,
  period: { type: "month", month: "2027-04" },
  status: "closed",
  pending: null,
  change: { type: "closed", application_number: 8 },
  reason: "Approved",
}
const keys = [crypto.randomUUID(), crypto.randomUUID(), crypto.randomUUID()] as const

export const journalCases: ToolCase[] = [
  {
    tool: "journal_account_records",
    args: { search: "100" },
    method: "GET",
    path: "/accounting/journals/accounts",
    query: { search: "100" },
  },
  {
    tool: "journal_account_save",
    args: { idempotency_key: keys[0], record: account },
    method: "POST",
    path: "/accounting/journals/accounts",
    body: account,
    headers: { "idempotency-key": keys[0] },
  },
  {
    tool: "journal_entry_records",
    args: { from: "2027-04-01", to: "2027-04-30", min_amount: 1000, status: "posted" },
    method: "GET",
    path: "/accounting/journals/entries",
    query: { from: "2027-04-01", to: "2027-04-30", min_amount: "1000", status: "posted" },
  },
  {
    tool: "journal_entry_save",
    args: { idempotency_key: keys[1], record: entry, step_up_token: stepUp },
    method: "POST",
    path: "/accounting/journals/entries",
    body: entry,
    headers: { "idempotency-key": keys[1], "x-system-step-up": stepUp },
    optionalStepUp: true,
  },
  {
    tool: "journal_ledger",
    args: { account_code: "100", from: "2027-04-01", to: "2027-04-30" },
    method: "GET",
    path: "/accounting/journals/ledgers",
    query: { account_code: "100", from: "2027-04-01", to: "2027-04-30" },
  },
  {
    tool: "journal_trial_balance",
    args: { from: "2027-04-01", to: "2027-04-30" },
    method: "GET",
    path: "/accounting/journals/trial-balances",
    query: { from: "2027-04-01", to: "2027-04-30" },
  },
  {
    tool: "journal_period_records",
    args: { id: period.id, history: true },
    method: "GET",
    path: "/accounting/journals/periods",
    query: { id: period.id, history: "true" },
  },
  {
    tool: "journal_period_save",
    args: { idempotency_key: keys[2], record: period, step_up_token: stepUp },
    method: "POST",
    path: "/accounting/journals/periods",
    body: period,
    headers: { "idempotency-key": keys[2], "x-system-step-up": stepUp },
    optionalStepUp: true,
  },
]
