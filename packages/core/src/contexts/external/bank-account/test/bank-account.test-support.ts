import type { BankAccountChangeValue } from "@open-base/core/external/bank-account/domain/values/bank-account-change.value"

type Fields = ConstructorParameters<typeof BankAccountChangeValue>[0]

/** 国内の銀行の、使用中の普通預金の口座。 */
export function bankAccountOf(extra: Partial<Fields> = {}): Fields {
  return {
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
    status: "active",
    reason: "Registered",
    ...extra,
  }
}
