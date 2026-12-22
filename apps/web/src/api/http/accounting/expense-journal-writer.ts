import { ApplicationError } from "@open-base/core/lib/errors"
import { ExpenseJournal } from "@open-base/core/accounting/expense/domain/services/expense-journal.service"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import { z } from "zod"
import { calculateJournalTax } from "@/api/http/accounting/journal-tax-calculation"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"
import type { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import { JournalDrafts } from "@open-base/core/accounting/journal/interface/operations/journal-drafts"
import type { RevisionAccess } from "@open-base/core/lib/d1/revision-access"

const code = z.string().regex(/^[0-9A-Za-z][0-9A-Za-z_.-]{0,19}$/)
const accountsSchema = z.strictObject({ expense: code, payable: code, cash: code })

/**
 * `EXPENSE_JOURNAL_ACCOUNTS` の勘定科目。`expense=600,payable=210,cash=100` の形で、経費の科目の既定、
 * 立て替えた従業員への未払金、払い戻しに使う科目を指定する。未設定ならnull、形が違えば例外。
 */
function parseExpenseJournalAccounts(value: string | undefined) {
  if (value === undefined || value.trim() === "") {
    return null
  }
  const pairs = value.split(",").map((pair) => pair.trim().split("="))
  const parsed = accountsSchema.safeParse(
    Object.fromEntries(pairs.map(([key, account]) => [key?.trim(), account?.trim()])),
  )
  if (!parsed.success || pairs.some((pair) => pair.length !== 2)) {
    throw new HTTPException(503, { message: "expense_journal_unavailable" })
  }
  return parsed.data
}

/**
 * 経費の承認と払い戻しの記録から、仕訳の下書きを同じバッチに並べる文を作る。`journal` の機能が有効で、
 * `EXPENSE_JOURNAL_ACCOUNTS` を設定したときだけ作る。下書きは計上せず、締めた期間の日付でも作る。
 * 下書きに結ぶ証憑は、立て替えた本人の添付として経費に結んだ内容のままかを同じバッチで確かめる。
 */
export function createExpenseJournalWriter(
  c: Context,
  actor: RevisionAccess & Readonly<{ permissionKeys: ReadonlySet<string> }>,
  disabled: readonly string[],
  setting: string | undefined,
) {
  const journal = new ExpenseJournal()
  const accountsOf = () =>
    disabled.includes("journal") ? null : parseExpenseJournalAccounts(setting)
  const evidence = async (entity: ExpenseEntity) => {
    const { evidence: items, claimant } = entity
    const evidenceReader = new SystemAttachmentEvidence(c)
    const prepared = await evidenceReader.prepare({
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
    })
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable") {
        throw new HTTPException(503, { message: "expense_evidence_unavailable" })
      }
      throw new HTTPException(409, { message: "expense_evidence_invalid" })
    }
    return prepared.guards
  }
  const prepare = async (
    draft: unknown,
    key: string,
    references: () => Promise<readonly D1PreparedStatement[]>,
  ) => {
    const drafts = new JournalDrafts(withRevisionAccess(c, actor), {
      accountId: actor.accountId,
      tax: calculateJournalTax(c, actor, disabled),
      references,
    })
    const prepared = await drafts.prepare(draft, key)
    return prepared instanceof ApplicationError ? prepared : prepared.statements
  }
  return async (entity: ExpenseEntity, key: string) => {
    const { status } = entity
    const accounts = status === "approved" || status === "reimbursed" ? accountsOf() : null
    if (!accounts) {
      return []
    }
    return status === "approved"
      ? prepare(journal.expense(entity, accounts, c.var.uuid()), key, () => evidence(entity))
      : prepare(journal.reimbursement(entity, accounts, c.var.uuid()), key, async () => [])
  }
}
