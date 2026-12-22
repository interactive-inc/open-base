import {
  ShareholderInspectionValue,
  type ShareholderInspectionCommand,
} from "@open-base/core/governance/shareholder/domain/values/shareholder-inspection.value"

export type ShareholderInspectionFailure =
  | "shareholder_inspection_revision_conflict"
  | "shareholder_inspection_closed"
  | "shareholder_inspection_content_fixed"
  | "shareholder_inspection_received_in_future"
  | "shareholder_inspection_responded_before_received"
  | "shareholder_inspection_responded_in_future"
  | "shareholder_human_decision_required"

/** 請求の版を記録するときに読む、会社の今日と要求の主体。 */
export type ShareholderInspectionContext = Readonly<{
  today: string
  /** 要求が人の本人から来たか。人の代理のAI、自律のAI、他のサービスは false。 */
  decidedByHuman: boolean
}>

type Props = Readonly<{
  id: string
  baseRevision: number
  requester: { type: "other" | "shareholder" | "creditor"; name: string }
  kinds: ("inspection" | "copy")[]
  statedReason: string
  receivedOn: string
  status: "received" | "complied" | "refused"
  respondedOn: string | null
  refusalReason:
    | "purpose_other_than_rights"
    | "obstruction_or_common_interest"
    | "selling_information"
    | "sold_information_within_two_years"
    | null
  note: string | null
}>

/**
 * 閲覧と謄写の請求の版。請求者、請求の種類、明らかにした理由、受け付けた日は最初の版から変えない。応じたか拒んだ
 * 請求には版を足さない。拒んだ記録は人が本人のセッションで残し、記録した人を対応した人とする。拒むかどうかは判定
 * しない。
 */
export class ShareholderInspectionEntity {
  readonly id
  readonly baseRevision
  readonly requester
  readonly kinds
  readonly statedReason
  readonly receivedOn
  readonly status
  readonly respondedOn
  readonly refusalReason
  readonly note

  private constructor(props: Props) {
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.requester = props.requester
    this.kinds = props.kinds
    this.statedReason = props.statedReason
    this.receivedOn = props.receivedOn
    this.status = props.status
    this.respondedOn = props.respondedOn
    this.refusalReason = props.refusalReason
    this.note = props.note
    Object.freeze(this)
  }

  static change(
    previous: ShareholderInspectionCommand | null,
    input: ShareholderInspectionCommand,
    context: ShareholderInspectionContext,
  ): ShareholderInspectionEntity | ShareholderInspectionFailure {
    const next = new ShareholderInspectionValue(input)
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "shareholder_inspection_revision_conflict"
    if (previous) {
      if (previous.status !== "received") return "shareholder_inspection_closed"
      if (
        JSON.stringify(previous.requester) !== JSON.stringify(next.requester) ||
        JSON.stringify(previous.kinds) !== JSON.stringify(next.kinds) ||
        previous.stated_reason !== next.stated_reason ||
        previous.received_on !== next.received_on
      )
        return "shareholder_inspection_content_fixed"
    }
    if (next.received_on > context.today) return "shareholder_inspection_received_in_future"
    if (next.responded_on !== null) {
      if (next.responded_on < next.received_on)
        return "shareholder_inspection_responded_before_received"
      if (next.responded_on > context.today) return "shareholder_inspection_responded_in_future"
    }
    if (next.status === "refused" && !context.decidedByHuman)
      return "shareholder_human_decision_required"
    return new ShareholderInspectionEntity({
      id: next.id,
      baseRevision: next.expected_revision,
      requester: next.requester,
      kinds: next.kinds,
      statedReason: next.stated_reason,
      receivedOn: next.received_on,
      status: next.status,
      respondedOn: next.responded_on,
      refusalReason: next.refusal_reason,
      note: next.note,
    })
  }
}
