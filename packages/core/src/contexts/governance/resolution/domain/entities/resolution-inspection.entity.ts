import {
  resolutionInspectionCommandSchema,
  type ResolutionInspectionCommand,
} from "@open-base/core/governance/resolution/domain/resolution-command"

export type ResolutionInspectionFailure =
  | "resolution_inspection_revision_conflict"
  | "resolution_inspection_closed"
  | "resolution_inspection_content_fixed"
  | "resolution_inspection_received_in_future"
  | "resolution_inspection_responded_before_received"
  | "resolution_inspection_responded_in_future"
  | "resolution_human_decision_required"

/** 請求の版を記録するときに読む、会社の今日と要求の主体。 */
export type ResolutionInspectionContext = Readonly<{ today: string; decidedByHuman: boolean }>

/**
 * 議事録か決議の省略の書面の閲覧と謄写の請求の版。請求の対象、請求者、種類、明らかにした理由、受け付けた日、裁判所の
 * 許可の参照は最初の版から変えない。応じたか拒んだ請求には版を足さない。拒んだ記録は人が本人のセッションで残し、記録した
 * 人を対応した人とする。拒むかどうかと、裁判所の許可が要るかは判定しない。
 */
export class ResolutionInspectionEntity {
  private constructor(readonly snapshot: Readonly<ResolutionInspectionCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: ResolutionInspectionCommand | null,
    input: ResolutionInspectionCommand,
    context: ResolutionInspectionContext,
  ): ResolutionInspectionEntity | ResolutionInspectionFailure {
    const next = Object.freeze(resolutionInspectionCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "resolution_inspection_revision_conflict"
    if (previous) {
      if (previous.status !== "received") return "resolution_inspection_closed"
      const fixed = (value: ResolutionInspectionCommand) =>
        JSON.stringify([
          value.target,
          value.requester,
          value.kinds,
          value.stated_reason,
          value.received_on,
          value.court_permission,
        ])
      if (fixed(previous) !== fixed(next)) return "resolution_inspection_content_fixed"
    }
    if (next.received_on > context.today) return "resolution_inspection_received_in_future"
    if (next.responded_on !== null) {
      if (next.responded_on < next.received_on)
        return "resolution_inspection_responded_before_received"
      if (next.responded_on > context.today) return "resolution_inspection_responded_in_future"
    }
    if (next.status === "refused" && !context.decidedByHuman)
      return "resolution_human_decision_required"
    return new ResolutionInspectionEntity(next)
  }
}
