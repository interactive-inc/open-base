import { groupBy } from "@open-base/core/lib/utils"
import type { ExpenseEntity } from "@open-base/core/expense/expense/domain/entities/expense.entity"

type ExpenseJournalAccounts = Readonly<{
  expense: string
  payable: string
  cash: string
  tax?: string | undefined
}>
const line = (
  side: "debit" | "credit",
  account: string,
  amount: number,
  allocation: Readonly<{ project_id?: string | undefined; organization_id?: string | undefined }>,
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
  ...(allocation.project_id === undefined ? {} : { project_id: allocation.project_id }),
  ...(allocation.organization_id === undefined
    ? {}
    : { organization_id: allocation.organization_id }),
})

/**
 * 承認した経費の仕訳の下書き。明細は税込のまま渡し、仮払消費税の科目があれば仕訳の側が控除できる税額を分ける。税率の組ごとに経費の科目を借方に、立て替えた従業員への未払金を
 * 貸方に置く。組の行には組の明細の区分と支払った日を写すので、仕訳の側が同じ端数処理で計算し直した税額と
 * 一致する。証憑は経費に結んだ添付をそのまま結ぶ。
 */
export class ExpenseJournal {
  expense(entity: ExpenseEntity, accounts: ExpenseJournalAccounts, id: string) {
    const result = entity.taxing.tax
    const account = entity.version.account_code ?? accounts.expense

    // 税率の組の中で、費用を負担する案件と部門ごとに行を分ける。明細は税込なので、分けても組の税額は変わらない。
    const groups = result.groups.flatMap((group) =>
      [
        ...groupBy(
          group.lines.flatMap((index) => entity.version.lines[index] ?? []),
          (item) => JSON.stringify([item.project_id, item.organization_id]),
        ).values(),
      ].map((items) => {
        const first = items[0]!

        return line(
          "debit",
          account,
          items.reduce((sum, item) => sum + item.amount_minor, 0),
          first,
          {
            category: first.category,
            taxed_on: entity.version.spent_on,
            date_basis: "delivery",
            transitional: first.transitional,
          },
        )
      }),
    )

    return {
      id,
      expected_revision: 0,
      entry_date: entity.version.spent_on,
      description: entity.version.purpose,
      counterparty: entity.version.payee.counterparty,
      lines: [...groups, ...this.byOrganization(entity, "credit", accounts.payable)],
      tax: { price_basis: "inclusive", rounding: result.rounding },
      source: {
        context: "expense",
        record_id: entity.id,
        revision: entity.revision,
      },
      corrects: null,
      evidence: entity.version.evidence.map((item) => ({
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

  /** 経費の額を、明細の部門ごとの行に分ける。部門ごとにも貸借を一致させるため。 */
  private byOrganization(entity: ExpenseEntity, side: "debit" | "credit", account: string) {
    return [...groupBy(entity.version.lines, (item) => item.organization_id)].map((group) =>
      line(
        side,
        account,
        group[1].reduce((sum, item) => sum + item.amount_minor, 0),
        { organization_id: group[0] },
        null,
      ),
    )
  }

  /** 取り消した承認の版を指す計上済みの仕訳があれば、その明細を戻す。 */
  reversal(entity: ExpenseEntity, id: string) {
    return {
      id,
      source: { context: "expense_void", record_id: entity.id, revision: entity.revision },
      reverses: {
        context: "expense",
        record_id: entity.id,
        revision: entity.version.expected_revision,
      },
    }
  }

  /** 払い戻した事実の仕訳の下書き。未払金を借方に、払い戻しに使った科目を貸方に置く。送金はしない。 */
  reimbursement(entity: ExpenseEntity, accounts: ExpenseJournalAccounts, id: string) {
    return {
      id,
      expected_revision: 0,
      entry_date:
        entity.version.change.type === "reimbursed"
          ? entity.version.change.reimbursed_on
          : entity.version.spent_on,
      description: "立て替えた経費の払い戻し",
      counterparty: null,
      lines: [
        ...this.byOrganization(entity, "debit", accounts.payable),
        ...this.byOrganization(entity, "credit", accounts.cash),
      ],
      tax: null,
      source: {
        context: "expense_reimbursement",
        record_id: entity.id,
        revision: entity.revision,
      },
      corrects: null,
      evidence: [],
      status: "draft",
      change: { type: "drafted" },
      reason: "払い戻した事実の記録から起こした下書き",
    }
  }
}
