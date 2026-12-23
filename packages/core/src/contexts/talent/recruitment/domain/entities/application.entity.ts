import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import { z } from "zod"
import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import type { ApplicationChangeValue } from "@open-base/core/talent/recruitment/domain/values/application-change.value"
import { ApplicationTransitionService } from "@open-base/core/talent/recruitment/domain/services/application-transition.service"
import type { PostingEntity } from "@open-base/core/talent/recruitment/domain/entities/posting.entity"

const applicationTransitionService = new ApplicationTransitionService()

/** 版ごとに導いて残す項目。 */
const derivedSchema = z.object({
  proposedBy: z.uuid().nullable(),
  approval: z
    .strictObject({
      application_number: z.number().int().positive(),
      offer_revision: z.number().int().positive(),
    })
    .nullable(),
  conditionDifferences: z.array(z.string()).nullable(),
  eraseDueOn: z.iso.date().nullable(),
})

type Props = Readonly<{
  version: ApplicationChangeValue
  /** 今の内定の案を出した人のアカウント。 */
  proposedBy: string | null
  /** 内定の承認。`offer_revision` は承認した案の版。 */
  approval: Readonly<{ application_number: number; offer_revision: number }> | null
  /** 募集で示した条件と内定の条件で、違う項目の名前。 */
  conditionDifferences: string[] | null
  /** 選考を終えた候補者を消去する期限。 */
  eraseDueOn: string | null
}>

/** 版を足す人と、その版で確かめた求人と承認。 */
type Selection = Readonly<{
  accountId: string
  employeeId: string
  /** 応募が属する求人の最新の版。選考に関わる人と消去までの日数はここから読む。 */
  posting: PostingEntity
  /** 応募した時に示していた求人の版。内定の条件との差を求める。 */
  shown: PostingEntity
  approval: ApprovedSubmission | null
}>

/** 申請の本文の上限。承認の画面に一度に出せる大きさに抑える。 */
const MAX_TERMS_LENGTH = 10000

/** 暦日を日数だけ進める。日付は `YYYY-MM-DD` の UTC の暦日として扱う。 */
const addDays = (date: string, days: number) =>
  new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)

/**
 * 候補者と応募の版。受け付けた版から、評価、段階の進行、不採用、辞退、内定の案、承認を受けた内定、
 * 承諾か辞退、従業員台帳への引き渡し、訂正、取消を新しい版として足す。操作する人は、応募が属する
 * 求人の最新の版で選考に関わる人でなければならない。
 */
export class ApplicationEntity {
  readonly version
  readonly proposedBy
  readonly approval
  readonly conditionDifferences
  readonly eraseDueOn

  constructor(props: Props) {
    const derived = derivedSchema.parse(props)

    this.version = props.version
    this.proposedBy = derived.proposedBy
    this.approval = derived.approval
    this.conditionDifferences = derived.conditionDifferences
    this.eraseDueOn = derived.eraseDueOn
    Object.freeze(this)
  }

  /** 応募を受け付けた最初の版。 */
  static open(command: ApplicationChangeValue, selection: Selection) {
    if (command.expected_revision !== 0) {
      return new ConflictError("recruitment_application_revision_conflict")
    }

    if (!ApplicationEntity.isSelectable(command, selection)) {
      return new ForbiddenError("recruitment_selector_required")
    }

    if (selection.posting.version.status !== "open") {
      return new ConflictError("recruitment_posting_closed")
    }

    if (
      command.change.type !== "applied" ||
      command.posting_revision !== selection.posting.revision ||
      command.stage !== selection.posting.version.stages[0] ||
      command.evaluations.length > 0 ||
      command.offer !== null ||
      selection.shown.id !== command.posting_id
    ) {
      return new ConflictError("invalid_recruitment_application_transition")
    }

    return new ApplicationEntity({
      version: command,
      proposedBy: null,
      approval: null,
      conditionDifferences: null,
      eraseDueOn: null,
    })
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /**
   * 承認の申請の本文にする内定の案。候補者の氏名や連絡先を入れず、応募の識別子と条件だけを渡す。
   * 承認の記録はSystemに残り、候補者の消去の対象にならないため。
   */
  get approvalPayload() {
    if (this.version.status !== "offer_proposed" || this.version.offer === null) {
      return null
    }

    return {
      application_id: this.id,
      application_revision: this.revision,
      offer_terms: JSON.stringify({
        posting_id: this.version.posting_id,
        posting_revision: this.version.posting_revision,
        offer: this.version.offer,
        condition_differences: this.conditionDifferences,
      }),
    }
  }

  /** 次の版。 */
  change(command: ApplicationChangeValue, selection: Selection) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("recruitment_application_revision_conflict")
    }

    if (!ApplicationEntity.isSelectable(command, selection)) {
      return new ForbiddenError("recruitment_selector_required")
    }

    if (
      command.id !== this.id ||
      this.version.status === "handed_over" ||
      !applicationTransitionService.allowsApplicationTransition(
        this.version,
        command,
        selection.posting.version,
        selection.employeeId,
      ) ||
      selection.shown.id !== command.posting_id
    ) {
      return new ConflictError("invalid_recruitment_application_transition")
    }

    const approval =
      command.change.type === "offered"
        ? this.approve(command.change.application_number, selection.approval)
        : this.approval

    if (approval instanceof ConflictError) {
      return approval
    }

    const next = new ApplicationEntity({
      version: command,
      proposedBy: command.change.type === "offer_proposed" ? selection.accountId : this.proposedBy,
      approval,
      conditionDifferences:
        command.offer === null
          ? null
          : command.offer.conditions.differencesFrom(selection.shown.version.conditions),
      eraseDueOn: this.eraseDueOnOf(command, selection.posting.version.retention_days),
    })

    const payload = next.approvalPayload

    return payload && payload.offer_terms.length > MAX_TERMS_LENGTH
      ? new ConflictError("recruitment_offer_terms_too_long")
      : next
  }

  private static isSelectable(command: ApplicationChangeValue, selection: Selection) {
    return (
      selection.posting.id === command.posting_id &&
      selection.posting.isSelectedBy(selection.employeeId)
    )
  }

  /** この案の版を本文にした承認を確かめる。 */
  private approve(applicationNumber: number, approval: ApprovedSubmission | null) {
    const payload = this.approvalPayload

    if (!payload || !approval?.matches(applicationNumber, payload)) {
      return new ConflictError("recruitment_offer_approval_invalid")
    }

    return {
      application_number: applicationNumber,
      offer_revision: payload.application_revision,
    }
  }

  /**
   * 選考を終えた日に求人の消去までの日数を足した日。選考を終えた日が変わらなければ前の期限を保ち、
   * 後から求人の日数を変えても、終えた応募の期限を動かさない。
   */
  private eraseDueOnOf(command: ApplicationChangeValue, retentionDays: number) {
    if (!command.isClosed || command.closed_on === null) {
      return null
    }

    if (this.eraseDueOn && this.version.closed_on === command.closed_on) {
      return this.eraseDueOn
    }

    return addDays(command.closed_on, retentionDays)
  }
}
