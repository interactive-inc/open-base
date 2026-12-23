import { type ApplicationError, ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { ShareholderInspectionValue } from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"

/** 請求の版を記録するときに読む、会社の今日と要求の主体。 */
type ShareholderInspectionContext = Readonly<{
  today: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
}>

type Props = Readonly<{
  /** 利用者が送った版。 */
  version: ShareholderInspectionValue
}>

/**
 * 閲覧と謄写の請求の版。請求者、請求の種類、明らかにした理由、受け付けた日は最初の版から変えない。応じたか拒んだ
 * 請求には版を足さない。拒んだ記録は人が本人のセッションで残し、記録した人を対応した人とする。拒むかどうかは判定
 * しない。
 */
export class ShareholderInspectionEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  static open(
    command: ShareholderInspectionValue,
    context: ShareholderInspectionContext,
  ): ShareholderInspectionEntity | ApplicationError {
    if (command.expected_revision !== 0) {
      return new ConflictError("shareholder_inspection_revision_conflict")
    }

    return ShareholderInspectionEntity.answered(command, context)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  change(
    command: ShareholderInspectionValue,
    context: ShareholderInspectionContext,
  ): ShareholderInspectionEntity | ApplicationError {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("shareholder_inspection_revision_conflict")
    }

    if (this.version.status !== "received") {
      return new ConflictError("shareholder_inspection_closed")
    }

    if (!command.hasSameRequest(this.version)) {
      return new ConflictError("shareholder_inspection_content_fixed")
    }

    return ShareholderInspectionEntity.answered(command, context)
  }

  /** どの版でも、受け付けた日と対応した日を今日までにし、拒んだ記録を人の本人に限る。 */
  private static answered(
    command: ShareholderInspectionValue,
    context: ShareholderInspectionContext,
  ): ShareholderInspectionEntity | ApplicationError {
    if (command.received_on > context.today) {
      return new ConflictError("shareholder_inspection_received_in_future")
    }

    if (command.responded_on !== null && command.responded_on < command.received_on) {
      return new ConflictError("shareholder_inspection_responded_before_received")
    }

    if (command.responded_on !== null && command.responded_on > context.today) {
      return new ConflictError("shareholder_inspection_responded_in_future")
    }

    if (command.status === "refused" && !context.decidedByHuman) {
      return new ForbiddenError("shareholder_human_decision_required")
    }

    return new ShareholderInspectionEntity({ version: command })
  }
}
