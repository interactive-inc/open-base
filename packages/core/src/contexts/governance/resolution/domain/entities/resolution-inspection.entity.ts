import { ConflictError, ForbiddenError } from "@open-base/core/lib/errors"
import type { ResolutionInspectionValue } from "@open-base/core/governance/resolution/domain/values/resolution-inspection.value"

type Props = Readonly<{ version: ResolutionInspectionValue }>

/** 請求の版を記録するときに読む、会社の今日と要求の主体。 */
type ResolutionInspectionContext = Readonly<{ today: string; decidedByHuman: boolean }>

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版。請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の
 * 許可の参照は最初の版から変えない。応じたか拒んだ請求には版を足さない。拒んだ記録は人が本人のセッションで残し、記録した
 * 人を対応した人とする。拒むかどうかと、裁判所の許可が要るかは判定しない。
 */
export class ResolutionInspectionEntity {
  readonly version

  constructor(props: Props) {
    this.version = props.version
    Object.freeze(this)
  }

  /** 最初の版。 */
  static open(command: ResolutionInspectionValue, context: ResolutionInspectionContext) {
    if (command.expected_revision !== 0) {
      return new ConflictError("resolution_inspection_revision_conflict")
    }

    return ResolutionInspectionEntity.settle(command, context)
  }

  get id() {
    return this.version.id
  }

  get revision() {
    return this.version.revision
  }

  /** 次の版。 */
  change(command: ResolutionInspectionValue, context: ResolutionInspectionContext) {
    if (command.expected_revision !== this.revision) {
      return new ConflictError("resolution_inspection_revision_conflict")
    }

    if (this.version.status !== "received") {
      return new ConflictError("resolution_inspection_closed")
    }

    if (!command.isSameRequest(this.version)) {
      return new ConflictError("resolution_inspection_content_fixed")
    }

    return ResolutionInspectionEntity.settle(command, context)
  }

  /** 最初の版と次の版に共通の、日付の順と拒んだ人の確かめ。 */
  private static settle(command: ResolutionInspectionValue, context: ResolutionInspectionContext) {
    if (command.received_on > context.today) {
      return new ConflictError("resolution_inspection_received_in_future")
    }

    if (command.responded_on !== null && command.responded_on < command.received_on) {
      return new ConflictError("resolution_inspection_responded_before_received")
    }

    if (command.responded_on !== null && command.responded_on > context.today) {
      return new ConflictError("resolution_inspection_responded_in_future")
    }

    if (command.status === "refused" && !context.decidedByHuman) {
      return new ForbiddenError("resolution_human_decision_required")
    }

    return new ResolutionInspectionEntity({ version: command })
  }
}
