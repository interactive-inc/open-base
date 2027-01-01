import type { ToolCase } from "@/mcp/tests/support/tool-cases"

const key = crypto.randomUUID()
const account = {
  id: crypto.randomUUID(),
  expected_revision: 0,
  counterparty_id: crypto.randomUUID(),
  bank_code: "0000",
  bank_name: "Example Bank",
  branch_code: "001",
  branch_name: "Head Office",
  type: "ordinary",
  number: "0012345",
  holder_name: "Example Holdings",
  holder_name_kana: "エグザンプルホールディングス",
  status: "active",
  reason: "Confirmed by phone",
}

export const bankAccountCases: ToolCase[] = [
  {
    tool: "list_counterparty_bank_accounts",
    args: { counterparty_id: account.counterparty_id, status: "active", search: "Example" },
    method: "GET",
    path: "/external/bank-accounts",
    query: { counterparty_id: account.counterparty_id, status: "active", search: "Example" },
  },
  {
    tool: "save_counterparty_bank_account",
    args: { idempotency_key: key, record: account },
    method: "POST",
    path: "/external/bank-accounts",
    body: account,
    headers: { "idempotency-key": key },
  },
  {
    tool: "delete_counterparty_bank_account",
    args: { id: account.id, expected_revision: 1 },
    method: "DELETE",
    path: `/external/bank-accounts/${account.id}`,
    query: { expected_revision: "1" },
  },
]
