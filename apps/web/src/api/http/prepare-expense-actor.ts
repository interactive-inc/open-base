import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { prepareExpenseJournal } from "@/api/http/prepare-expense-journal"
import { prepareExpenseTax } from "@/api/http/prepare-expense-tax"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { prepareSystemAttachmentEvidence } from "@/lib/system/operations/prepare-system-attachment-evidence"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { requestControls } from "@/lib/http/request-controls"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import { requireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { requireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

export type ExpensePermission = "expense:read" | "expense:write" | "expense:settle"

/**
 * 経費精算の主体。在籍と経費の権限をSystemとCompanyで確かめる。承認と取消はSystemの申請と判断で本人以外の
 * 承認を確かめ、承認する人の会社上の資格は手続きの判断の規則（Company）が決める。支払先の登録、税額、
 * 控除の割合は消費税の公開操作で、支払先の取引先は取引先の公開操作で、証憑はSystemの添付で求め、どれも
 * 版の追記と同じバッチで照合する。仕訳の下書きは仕訳の公開操作で同じバッチに並べる。
 */
export async function prepareExpenseActor(c: Context<HonoEnv>, permission: ExpensePermission) {
  const actor = await prepareEmployedActor(c, permission)
  if (!actor.permissionKeys.has("expense:read"))
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  const requires = (feature: string, key: string) => {
    if (disabled.includes(feature) || !actor.permissionKeys.has(key))
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
  }
  const settles = actor.permissionKeys.has("expense:settle")
  const audits = settles || actor.permissionKeys.has("expense:audit")
  const procedure = c.env.EXPENSE_APPROVAL_PROCEDURE

  /** 申請番号の承認を、申請した人と、承認する版の前の版を記録した時刻で確かめる。 */
  const authorize = async (number: number, author: string, submittedAt: string) => {
    const result = await verifyApprovedSubmission(
      { env: { DB: actor.db } },
      { procedure, number, author, submittedAt, accountId: actor.accountId, at: actor.now },
    )
    if (result === "approval_unavailable")
      throw new HTTPException(503, { message: "expense_approval_unavailable" })
    if (result === "approval_invalid")
      throw new HTTPException(409, { message: "expense_approval_invalid" })
    requestControls.mark(c, "approval")
    return result
  }

  /**
   * 下書きと訂正の版で、支払先の取引先が支払った日に仕入先として利用中で、版と名称が最新のままかを確かめ、
   * 新しく足した証憑を立て替えた本人の添付として、内容のハッシュと名前を固定して同じバッチで紐付ける。
   */
  const references = async (expense: ExpenseEntity) => {
    if (!expense.checksPayee) return []
    const { payee, spent_on } = expense.snapshot
    const statements: D1PreparedStatement[] = []
    if (payee.counterparty) {
      requires("counterparty", "counterparty:read")
      const { id, revision, name } = payee.counterparty
      statements.push(
        requireActiveParty(actor.db, id, "supplier", spent_on),
        requireCustomerVersion(actor.db, id, revision, name),
      )
    }
    if (!expense.addedEvidence.length) return statements
    const prepared = await prepareSystemAttachmentEvidence(
      { env: { DB: actor.db } },
      {
        attachmentIds: expense.addedEvidence.map((item) => item.attachment_id),
        ownerAccountId: actor.accountId,
        linkedAttachmentIds: expense.reusedAttachmentIds,
        expected: expense.addedEvidence.map((item) => ({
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
    return [...statements, ...prepared.guards, ...prepared.effects]
  }

  return {
    ...actor,
    /** 全員の経費を読めなければ、立て替えた本人の経費だけを返す。 */
    owner: audits ? null : actor.accountId,
    expense: {
      accountId: actor.accountId,
      employeeId: actor.employeeId,
      today,
      settles,
      authorize,
      draft: prepareExpenseTax(actor, requires, c.env.EXPENSE_TAX_PERIOD_START),
      references,
      effects: prepareExpenseJournal(actor, disabled, c.env.EXPENSE_JOURNAL_ACCOUNTS),
    },
  }
}
