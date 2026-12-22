import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { createExpenseJournalWriter } from "@/api/http/accounting/expense-journal-writer"
import { calculateExpenseTax } from "@/api/http/accounting/expense-tax-calculation"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { SystemAttachmentEvidence } from "@open-base/core/system/attachment/interface/operations/system-attachment-evidence"
import type { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import { RequireActiveParty } from "@open-base/core/external/counterparty/interface/queries/require-active-party"
import { RequireCustomerVersion } from "@open-base/core/external/counterparty/interface/queries/require-customer-version"

/**
 * 経費精算の主体。在籍と経費の権限をSystemとCompanyで確かめる。承認と取消はSystemの申請と判断で本人以外の
 * 承認を確かめ、承認する人の会社上の資格は手続きの判断の規則（Company）が決める。支払先の登録、税額、
 * 控除の割合は消費税の公開操作で、支払先の取引先は取引先の公開操作で、証憑はSystemの添付で求め、どれも
 * 版の追記と同じバッチで照合する。仕訳の下書きは仕訳の公開操作で同じバッチに並べる。
 */
export class ExpenseIntegration {
  private readonly disabled: ReturnType<typeof resolveDisabledFeatureKeys>
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
    })

    const today = c.var.businessDateOf(actor.now.toISOString())

    this.today = today
  }
  get accountId() {
    return this.actor.accountId
  }
  get employeeId() {
    return this.actor.employeeId
  }
  get settles() {
    return this.actor.permissionKeys.has("expense:settle")
  }
  get owner() {
    return this.settles || this.actor.permissionKeys.has("expense:audit")
      ? null
      : this.actor.accountId
  }
  get draft() {
    return calculateExpenseTax(
      this.c,
      this.actor,
      this.requires,
      this.c.env.EXPENSE_TAX_PERIOD_START,
    )
  }
  get effects() {
    return createExpenseJournalWriter(
      this.c,
      this.actor,
      this.disabled,
      this.c.env.EXPENSE_JOURNAL_ACCOUNTS,
    )
  }
  readonly today: string

  private readonly requires = (feature: string, key: string) => {
    if (this.disabled.includes(feature) || !this.actor.permissionKeys.has(key)) {
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
    }
  }

  /** 申請番号の承認を、申請した人と、承認する版の前の版を記録した時刻で確かめる。 */
  readonly authorize = async (number: number, author: string, submittedAt: string) => {
    return this.c.var.verifyApproval({
      subject: "expense",
      procedure: this.c.env.EXPENSE_APPROVAL_PROCEDURE,
      number,
      author,
      submittedAt,
      accountId: this.actor.accountId,
      at: this.actor.now,
    })
  }

  /**
   * 下書きと訂正の版で、支払先の取引先が支払った日に仕入先として利用中で、版と名称が最新のままかを確かめ、
   * 新しく足した証憑を立て替えた本人の添付として、内容のハッシュと名前を固定して同じバッチで紐付ける。
   */
  readonly references = async (expense: ExpenseEntity) => {
    if (!expense.checksPayee) {
      return []
    }
    const { payee, spentOn: spent_on } = expense
    const statements: D1PreparedStatement[] = []
    if (payee.counterparty) {
      this.requires("counterparty", "counterparty:read")
      const { id, revision, name } = payee.counterparty
      statements.push(
        new RequireActiveParty(this.c).execute({ id, role: "supplier", date: spent_on }),
        new RequireCustomerVersion(this.c).execute({ id, revision, name }),
      )
    }
    if (!expense.addedEvidence.length) {
      return statements
    }
    const evidenceReader = new SystemAttachmentEvidence(this.c)
    const prepared = await evidenceReader.prepare({
      attachmentIds: expense.addedEvidence.map((item) => item.attachment_id),
      ownerAccountId: this.actor.accountId,
      linkedAttachmentIds: expense.reusedAttachmentIds,
      expected: expense.addedEvidence.map((item) => ({
        id: item.attachment_id,
        sha256: item.sha256,
        fileName: item.file_name,
        contentType: item.content_type,
        byteSize: item.byte_size,
      })),
      at: this.actor.now,
    })
    if (prepared instanceof Error) {
      if (prepared.kind === "unexpected" || prepared.kind === "unavailable") {
        throw new HTTPException(503, { message: "expense_evidence_unavailable" })
      }
      throw new HTTPException(409, { message: "expense_evidence_invalid" })
    }
    return [...statements, ...prepared.guards, ...prepared.effects]
  }
}
