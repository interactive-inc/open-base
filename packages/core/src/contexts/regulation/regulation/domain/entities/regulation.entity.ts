import { ConflictError } from "@open-base/core/lib/errors"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import type { RegulationEventEntity } from "@open-base/core/regulation/regulation/domain/entities/regulation-event.entity"
import type { RegulationChangeValue } from "@open-base/core/regulation/regulation/domain/values/regulation-change.value"

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: RegulationChangeValue
  /** 最後の下書きの版を記録した人のアカウント。確定の承認は、この人以外の判断を求める。 */
  draftedBy: string
  /** 最後に確定した版。改定の下書きを足しても、承認を受けて確定するまでこの版が最新の確定の版として残る。 */
  established: Readonly<{
    version: number
    revision: number
    application_number: number
    effective_from: string
    effective_until: string | null
  }> | null
  /** 前の版に無く、この版で紐付ける原本。保存した版は紐付け済みなので空。 */
  addedDocuments: RegulationChangeValue["documents"]
}>

/**
 * 規程か協定の版。下書きは何度でも直せ、確定は直前の下書きの版を本文にした承認を、その下書きを記録した人以外が
 * 判断したときだけ足せる。確定の版は下書きの内容を変えず、確定の通し番号を持つ。施行した版は変えず、改定は確定した
 * 規程に下書きを足し、承認を受けて確定するまで前の確定の版が残る。改定の施行日は前の確定の版の施行日より後にする。
 * 取消は一度も確定していない下書きだけで、取り消した規程には版を足さない。種類は最初の版から変えない。
 */
export class RegulationEntity {
  readonly version
  readonly draftedBy
  readonly established
  readonly addedDocuments

  constructor(props: Props) {
    this.version = props.version
    this.draftedBy = props.draftedBy
    this.established = props.established
    this.addedDocuments = props.addedDocuments

    if (!this.isConsistent) {
      throw new Error("inconsistent regulation")
    }

    Object.freeze(this)
  }

  /** 最初の下書き。前の版が無いので、改定の要点を持たない。 */
  static open(command: RegulationChangeValue, context: Readonly<{ accountId: string }>) {
    if (command.expected_revision !== 0) {
      return new ConflictError("regulation_revision_conflict")
    }

    if (command.change.type !== "drafted" || command.amendment_summary !== null) {
      return new ConflictError("invalid_regulation_transition")
    }

    const addedDocuments = command.documentsAddedTo(null)

    if (!addedDocuments) {
      return new ConflictError("invalid_regulation_transition")
    }

    return new RegulationEntity({
      version: command,
      draftedBy: context.accountId,
      established: null,
      addedDocuments,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  get status() {
    return this.version.change.type === "drafted" ? "draft" : this.version.change.type
  }

  /** 確定の版の通し番号。確定の版だけが持ち、下書きと取消の版では null。 */
  get establishedVersion() {
    return this.status === "established" ? (this.established?.version ?? null) : null
  }

  /**
   * 下書きの版を承認に回す本文。下書きでなければ無い。版は追記だけで変えないため、規程の識別子と下書きの版で承認する
   * 内容が一つに決まる。`regulation_terms` は判断の画面に出す要約で、本文は載せず文字数と原本の件数だけを載せる。
   */
  get approvalPayload() {
    if (this.status !== "draft") {
      return null
    }

    return {
      regulation_action: "establish",
      regulation_record_id: this.id,
      regulation_record_revision: this.revision,
      regulation_terms: JSON.stringify({
        kind: this.version.kind,
        title: this.version.title,
        version: (this.established?.version ?? 0) + 1,
        effective_from: this.version.effective_from,
        effective_until: this.version.effective_until,
        body_length: this.version.body.length,
        limits: this.version.limits.length,
        documents: this.version.documents.length,
        amendment_summary: this.version.amendment_summary,
      }),
    }
  }

  /** 従業員が読んで確認する版か。確定していて、取り消していない周知がある。 */
  isNoticed(events: readonly RegulationEventEntity[]) {
    return (
      this.status === "established" && events.some((event) => event.notifies(this.revision, events))
    )
  }

  /** その日が、施行日から終了日までに入る確定の版か。 */
  isEffectiveOn(day: string) {
    return (
      this.status === "established" &&
      this.version.effective_from <= day &&
      (this.version.effective_until === null || day <= this.version.effective_until)
    )
  }

  /** 更新の担当者に知らせてよい日か。終了日の `notice_days` 日前から終了日まで。担当者の無い規程には無い。 */
  isRenewalDueOn(day: string) {
    if (this.version.renewal === null || this.version.effective_until === null) {
      return false
    }

    const opens = new Date(`${this.version.effective_until}T00:00:00Z`)

    opens.setUTCDate(opens.getUTCDate() - this.version.renewal.notice_days)

    return day >= opens.toISOString().slice(0, 10) && day <= this.version.effective_until
  }

  /** 次の版。確定の版では、直前の下書きの版に結び付いた承認を確かめ、通し番号を進める。 */
  change(
    command: RegulationChangeValue,
    context: Readonly<{
      accountId: string
      /** 確定の版で、直前の下書きの版を本文にした承認。 */
      approval: ApprovedSubmission | null
    }>,
  ) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("regulation_revision_conflict")
    }

    if (this.status === "cancelled") {
      return new ConflictError("regulation_cancelled")
    }

    if (command.id !== this.id || command.kind !== this.version.kind) {
      return new ConflictError("invalid_regulation_transition")
    }

    if (command.change.type !== "drafted" && !this.canSettle(command)) {
      return new ConflictError("invalid_regulation_transition")
    }

    if (command.change.type === "drafted") {
      if (this.established === null && command.amendment_summary !== null) {
        return new ConflictError("invalid_regulation_transition")
      }

      if (this.established !== null && command.amendment_summary === null) {
        return new ConflictError("regulation_amendment_summary_required")
      }
    }

    if (this.established !== null && command.effective_from <= this.established.effective_from) {
      return new ConflictError("regulation_effective_from_not_after_previous")
    }

    const addedDocuments = command.documentsAddedTo(this.version)

    if (!addedDocuments) {
      return new ConflictError("invalid_regulation_transition")
    }

    if (command.change.type !== "established") {
      return new RegulationEntity({
        version: command,
        draftedBy: command.change.type === "drafted" ? context.accountId : this.draftedBy,
        established: this.established,
        addedDocuments,
      })
    }

    const payload = this.approvalPayload

    if (!payload || !context.approval?.matches(command.change.application_number, payload)) {
      return new ConflictError("regulation_approval_invalid")
    }

    return new RegulationEntity({
      version: command,
      draftedBy: this.draftedBy,
      established: {
        version: (this.established?.version ?? 0) + 1,
        revision: command.revision,
        application_number: command.change.application_number,
        effective_from: command.effective_from,
        effective_until: command.effective_until,
      },
      addedDocuments,
    })
  }

  /** 下書きの内容を変えずに確定か取消にする版か。取消は一度も確定していない規程だけ。 */
  private canSettle(command: RegulationChangeValue) {
    return (
      this.status === "draft" &&
      this.version.hasSameContent(command) &&
      (command.change.type === "established" || this.established === null)
    )
  }

  /** 確定の版が、自分の版の番号、承認、有効期間を最後の確定として持つか。 */
  private get isConsistent() {
    return (
      this.version.change.type !== "established" ||
      (this.established?.revision === this.revision &&
        this.established.application_number === this.version.change.application_number &&
        this.established.effective_from === this.version.effective_from &&
        this.established.effective_until === this.version.effective_until)
    )
  }
}
