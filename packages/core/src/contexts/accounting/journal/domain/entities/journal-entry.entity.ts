import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { EntryChangeValue } from "@open-base/core/accounting/journal/domain/values/entry-change.value"
import { JournalTaxResultValue } from "@open-base/core/accounting/journal/domain/values/journal-tax-result.value"
import type { JournalAccountEntity } from "@open-base/core/accounting/journal/domain/entities/journal-account.entity"
import { CheckEntryAccountsService } from "@open-base/core/accounting/journal/domain/services/check-entry-accounts.service"
import { CheckEntryCorrectionService } from "@open-base/core/accounting/journal/domain/services/check-entry-correction.service"
import { ReconcileEntryTaxService } from "@open-base/core/accounting/journal/domain/services/reconcile-entry-tax.service"

/** 版を足すときに、仕訳の外から読んで確かめるもの。 */
type References = Readonly<{
  accountId: string
  /** 下書きと訂正の版で、消費税の公開操作で計算した税額。 */
  tax: unknown
  /** 行が使う勘定科目の、取り消していない最新の版。 */
  accounts: readonly JournalAccountEntity[]
  /** 訂正する元の仕訳の最新の版と、取消の仕訳を既に計上したか。 */
  original: Readonly<{ entry: EntryChangeValue; reversed: boolean }> | null
}>

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: EntryChangeValue
  /** 最後の下書きの版を記録した人のアカウント。計上の承認は、この人以外の判断を求める。 */
  preparedBy: string
  approval: Readonly<{ application_number: number; entry_revision: number }> | null
  taxResult: JournalTaxResultValue | null
  /** この版で新しく結ぶ証憑。保存した版を読んだときは結び終えているので空。 */
  addedEvidence: EntryChangeValue["evidence"]
}>

/**
 * 仕訳の版。下書きは訂正でき、承認を受けた下書きの版だけを計上する。計上と取消の後は版を足さない。
 * 計上した仕訳の訂正は、取消の仕訳と新しい仕訳を、元の仕訳に結び付けて足す。
 */
export class JournalEntryEntity {
  readonly version
  readonly preparedBy
  readonly approval
  readonly taxResult
  readonly addedEvidence

  constructor(props: Props) {
    this.version = props.version
    this.preparedBy = props.preparedBy
    this.approval = props.approval
    this.taxResult = props.taxResult
    this.addedEvidence = props.addedEvidence
    Object.freeze(this)
  }

  /** 最初の下書き。 */
  static open(command: EntryChangeValue, context: References) {
    if (command.expected_revision !== 0) {
      return new ConflictError("journal_entry_revision_conflict")
    }

    const added = command.evidenceAddedTo(null)

    if (command.change.type !== "drafted" || added === null) {
      return new ConflictError("invalid_journal_entry_transition")
    }

    const failure = JournalEntryEntity.checkReferences(command, context)

    if (failure) {
      return failure
    }

    const taxResult = JournalEntryEntity.reconcile(command, context.tax)

    if (taxResult instanceof ApplicationError) {
      return taxResult
    }

    return new JournalEntryEntity({
      version: command,
      preparedBy: context.accountId,
      approval: null,
      taxResult,
      addedEvidence: added,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.expected_revision + 1
  }

  /** 取引先の名称と版が最新かを保存の前に確かめる版か。 */
  get checksCounterparty() {
    return this.version.isDraft && this.version.counterparty !== null
  }

  /**
   * 下書きの版を計上する申請の本文。下書きでなければ無い。版は追記だけで変えないため、記録の識別子と版で承認する
   * 内容が一つに決まる。`journal_terms` は判断の画面に出す要約で、明細は件数だけを載せる。
   */
  get approvalPayload() {
    if (this.version.status !== "draft") {
      return null
    }

    const corrects = this.version.corrects

    const projects = new Set(
      this.version.lines.flatMap((line) => (line.project_id ? [line.project_id] : [])),
    )

    return {
      journal_action: "post",
      journal_record_id: this.id,
      journal_record_revision: this.revision,
      journal_terms: JSON.stringify({
        entry_date: this.version.entry_date,
        organization_id: this.version.organization_id,
        fiscal_transfer: this.version.fiscal_transfer,
        description: this.version.description,
        total_minor: this.version.totalMinor,
        line_count: this.version.lines.length,
        ...(projects.size ? { project_ids: [...projects] } : {}),
        ...(this.version.lines.some((line) => line.organization_id)
          ? { organization_ids: this.version.organizationIds }
          : {}),
        counterparty: this.version.counterparty?.name ?? null,
        corrects: corrects ? `${corrects.kind}:${corrects.entry_id}` : null,
      }),
    }
  }

  /** 次の版。計上の版では、直前の下書きの版を本文にした承認を確かめ、下書きの税額を引き継ぐ。 */
  change(
    command: EntryChangeValue,
    context: References &
      Readonly<{
        /** 計上の版で、直前の下書きの版を本文にした申請の承認。 */
        approval: ApprovedSubmission | null
        /** 計上の版で、仕訳の日付を含む期間を締めているか。 */
        closed: boolean
      }>,
  ) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("journal_entry_revision_conflict")
    }

    if (this.version.status !== "draft") {
      return new ConflictError("journal_entry_final")
    }

    const added = command.evidenceAddedTo(this.version)

    if (command.id !== this.id || !this.allows(command) || added === null) {
      return new ConflictError("invalid_journal_entry_transition")
    }

    const failure =
      command.change.type === "discarded"
        ? null
        : JournalEntryEntity.checkReferences(command, context)

    if (failure) {
      return failure
    }

    const taxResult = command.isDraft
      ? JournalEntryEntity.reconcile(command, context.tax)
      : this.taxResult

    if (taxResult instanceof ApplicationError) {
      return taxResult
    }

    if (command.change.type === "posted" && context.closed) {
      return new ConflictError("journal_period_closed")
    }

    const approval = this.approve(command, context.approval)

    if (approval instanceof ApplicationError) {
      return approval
    }

    return new JournalEntryEntity({
      version: command,
      preparedBy: command.isDraft ? context.accountId : this.preparedBy,
      approval,
      taxResult,
      addedEvidence: added,
    })
  }

  private allows(command: EntryChangeValue) {
    switch (command.change.type) {
      case "drafted":
        return false
      case "revised":
        return command.hasSameOrigin(this.version)
      case "posted":
      case "discarded":
        return command.hasSameContent(this.version)
    }
  }

  /** 行の勘定科目と、訂正する元の仕訳を確かめる。 */
  private static checkReferences(command: EntryChangeValue, context: References) {
    return (
      new CheckEntryAccountsService().checkEntryAccounts(command, context.accounts) ??
      new CheckEntryCorrectionService().checkEntryCorrection(command, context.original)
    )
  }

  /** 計算した税額を確かめ、明細と一致するときだけ版に固定する。 */
  private static reconcile(command: EntryChangeValue, tax: unknown) {
    const result = tax === null ? null : JournalTaxResultValue.from(tax)

    if (result instanceof ApplicationError) {
      return result
    }

    return new ReconcileEntryTaxService().reconcileEntryTax(command, result) ?? result
  }

  /** 計上の版では、直前の下書きの版を本文にした承認を確かめる。 */
  private approve(command: EntryChangeValue, approval: ApprovedSubmission | null) {
    if (command.change.type !== "posted") {
      return null
    }

    const payload = this.approvalPayload

    if (!payload || !approval?.matches(command.change.application_number, payload)) {
      return new ConflictError("journal_approval_invalid")
    }

    return {
      application_number: command.change.application_number,
      entry_revision: this.revision,
    }
  }
}
