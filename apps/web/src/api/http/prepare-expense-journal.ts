import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { prepareJournalTax } from "@/api/http/prepare-journal-tax"
import { prepareSystemAttachmentEvidence } from "@/lib/system/operations/prepare-system-attachment-evidence"
import type { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import { openJournalDrafts } from "@open-base/core/accounting/journal/interface/operations/open-journal-drafts"
import type { CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const accountsSchema = z.strictObject({ expense: code, payable: code, cash: code })
type ExpenseJournalAccounts = z.infer<typeof accountsSchema>

/**
 * `EXPENSE_JOURNAL_ACCOUNTS` の勘定科目。`expense=600,payable=210,cash=100` の形で、経費の科目の既定、
 * 立て替えた従業員への未払金、払い戻しに使う科目を指定する。未設定ならnull、形が違えば例外。
 */
export function parseExpenseJournalAccounts(value: string | undefined) {
  if (value === undefined || value.trim() === "") return null
  const pairs = value.split(",").map((pair) => pair.trim().split("="))
  const parsed = accountsSchema.safeParse(
    Object.fromEntries(pairs.map(([key, account]) => [key?.trim(), account?.trim()])),
  )
  if (!parsed.success || pairs.some((pair) => pair.length !== 2))
    throw new HTTPException(503, { message: "expense_journal_unavailable" })
  return parsed.data
}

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
export function expenseJournalDraft(
  entity: ExpenseEntity,
  accounts: ExpenseJournalAccounts,
  id: string = crypto.randomUUID(),
) {
  const { snapshot } = entity
  const result = snapshot.tax_result
  const account = snapshot.account_code ?? accounts.expense
  const groups = result.groups.flatMap((group) => {
    const first = snapshot.lines[group.lines[0] ?? -1]
    const tax = first && {
      category: first.category,
      taxed_on: snapshot.spent_on,
      date_basis: "delivery",
      transitional: first.transitional,
    }
    return group.total_minor > 0 && tax ? [line("debit", account, group.total_minor, tax)] : []
  })
  return {
    id,
    expected_revision: 0,
    entry_date: snapshot.spent_on,
    description: snapshot.purpose,
    counterparty: snapshot.payee.counterparty,
    lines: [...groups, line("credit", accounts.payable, snapshot.total_minor, null)],
    tax: { price_basis: "inclusive", rounding: result.rounding },
    source: {
      context: "expense",
      record_id: snapshot.id,
      revision: snapshot.expected_revision + 1,
    },
    corrects: null,
    evidence: snapshot.evidence.map((item) => ({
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
export function reimbursementJournalDraft(
  entity: ExpenseEntity,
  accounts: ExpenseJournalAccounts,
  id: string = crypto.randomUUID(),
) {
  const { snapshot } = entity
  const { change } = snapshot
  return {
    id,
    expected_revision: 0,
    entry_date: change.type === "reimbursed" ? change.reimbursed_on : snapshot.spent_on,
    description: "立て替えた経費の払い戻し",
    counterparty: null,
    lines: [
      line("debit", accounts.payable, snapshot.total_minor, null),
      line("credit", accounts.cash, snapshot.total_minor, null),
    ],
    tax: null,
    source: {
      context: "expense_reimbursement",
      record_id: snapshot.id,
      revision: snapshot.expected_revision + 1,
    },
    corrects: null,
    evidence: [],
    status: "draft",
    change: { type: "drafted" },
    reason: "払い戻した事実の記録から起こした下書き",
  }
}

/**
 * 経費の承認と払い戻しの記録から、仕訳の下書きを同じバッチに並べる文を作る。`journal` の機能が有効で、
 * `EXPENSE_JOURNAL_ACCOUNTS` を設定したときだけ作る。下書きは計上せず、締めた期間の日付でも作る。
 * 下書きに結ぶ証憑は、立て替えた本人の添付として経費に結んだ内容のままかを同じバッチで確かめる。
 */
export function prepareExpenseJournal(
  actor: CatalogStorageContext & Readonly<{ permissionKeys: ReadonlySet<string> }>,
  disabled: readonly string[],
  setting: string | undefined,
) {
  const accountsOf = () =>
    disabled.includes("journal") ? null : parseExpenseJournalAccounts(setting)
  const evidence = async (entity: ExpenseEntity) => {
    const { evidence: items, claimant } = entity.snapshot
    const prepared = await prepareSystemAttachmentEvidence(
      { env: { DB: actor.db } },
      {
        attachmentIds: items.map((item) => item.attachment_id),
        ownerAccountId: claimant.account_id,
        linkedAttachmentIds: new Set(items.map((item) => item.attachment_id)),
        expected: items.map((item) => ({
          id: item.attachment_id,
          sha256: item.sha256,
          fileName: item.file_name,
          contentType: item.content_type,
          byteSize: item.byte_size,
        })),
        at: actor.now,
      },
    )
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable")
        throw new HTTPException(503, { message: "expense_evidence_unavailable" })
      throw new HTTPException(409, { message: "expense_evidence_invalid" })
    }
    return prepared.guards
  }
  const prepare = async (
    draft: unknown,
    key: string,
    references: () => Promise<readonly D1PreparedStatement[]>,
  ) => {
    const drafts = openJournalDrafts(actor, {
      accountId: actor.accountId,
      tax: prepareJournalTax(actor, disabled),
      references,
    })
    const prepared = await drafts.prepare(draft, key)
    return typeof prepared === "string" ? prepared : prepared.statements
  }
  return async (entity: ExpenseEntity, key: string) => {
    const { status } = entity.snapshot
    const accounts = status === "approved" || status === "reimbursed" ? accountsOf() : null
    if (!accounts) return []
    return status === "approved"
      ? prepare(expenseJournalDraft(entity, accounts), key, () => evidence(entity))
      : prepare(reimbursementJournalDraft(entity, accounts), key, async () => [])
  }
}
