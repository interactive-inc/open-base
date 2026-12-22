import type { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"

type ExpenseJournalAccounts = Readonly<{ expense: string; payable: string; cash: string }>
const line = (
  side: "debit" | "credit",
  account: string,
  amount: number,
  tax: Readonly<{
    category: string
    taxed_on: string
    date_basis: string
    transitional: Readonly<Record<string, string>> | null
  }> | null,
) => ({
  side,
  account_code: account,
  sub_account_code: null,
  amount_minor: amount,
  role: "amount" as const,
  tax,
  memo: null,
})

/**
 * 承認した経費の仕訳の下書き。税込経理で、税率の組ごとに経費の科目を借方に、立て替えた従業員への未払金を
 * 貸方に置く。組の行には組の明細の区分と支払った日を写すので、仕訳の側が同じ端数処理で計算し直した税額と
 * 一致する。証憑は経費に結んだ添付をそのまま結ぶ。
 */
export class ExpenseJournal {
  expense(entity: ExpenseEntity, accounts: ExpenseJournalAccounts, id: string) {
    const result = entity.taxResult
    const account = entity.accountCode ?? accounts.expense

    const groups = result.groups.flatMap((group) => {
      const first = entity.lines[group.lines[0] ?? -1]

      const tax = first && {
        category: first.category,
        taxed_on: entity.spentOn,
        date_basis: "delivery",
        transitional: first.transitional,
      }

      return group.total_minor > 0 && tax ? [line("debit", account, group.total_minor, tax)] : []
    })

    return {
      id,
      expected_revision: 0,
      entry_date: entity.spentOn,
      description: entity.purpose,
      counterparty: entity.payee.counterparty,
      lines: [...groups, line("credit", accounts.payable, entity.totalMinor, null)],
      tax: { price_basis: "inclusive", rounding: result.rounding },
      source: {
        context: "expense",
        record_id: entity.id,
        revision: entity.expectedRevision + 1,
      },
      corrects: null,
      evidence: entity.evidence.map((item) => ({
        attachment_id: item.attachment_id,
        sha256: item.sha256,
        file_name: item.file_name,
        content_type: item.content_type,
        byte_size: item.byte_size,
      })),
      status: "draft",
      change: { type: "drafted" },
      reason: "承認された経費から起こした下書き",
    }
  }

  /** 払い戻した事実の仕訳の下書き。未払金を借方に、払い戻しに使った科目を貸方に置く。送金はしない。 */
  reimbursement(entity: ExpenseEntity, accounts: ExpenseJournalAccounts, id: string) {
    const change = entity.change

    return {
      id,
      expected_revision: 0,
      entry_date: change.type === "reimbursed" ? change.reimbursed_on : entity.spentOn,
      description: "立て替えた経費の払い戻し",
      counterparty: null,
      lines: [
        line("debit", accounts.payable, entity.totalMinor, null),
        line("credit", accounts.cash, entity.totalMinor, null),
      ],
      tax: null,
      source: {
        context: "expense_reimbursement",
        record_id: entity.id,
        revision: entity.expectedRevision + 1,
      },
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: "払い戻した事実の記録から起こした下書き",
    }
  }
}
