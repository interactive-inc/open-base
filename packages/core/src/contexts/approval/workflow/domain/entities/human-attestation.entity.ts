import { InvalidSystemWorkflowError } from "@open-base/core/approval/workflow/domain/errors"

type Props = Readonly<{
  id: string
  actorAccountId: string
  representedAccountId: string
  delegationId: string | null
  action: "approve" | "reject" | "return"
  comment: string | null
  decidedAt: Date
}>

/** 人が判断段階へ残した一つの判断。本人としての判断か、委任を使った代理の判断のどちらかになる。 */
export class HumanAttestationEntity {
  readonly id: Props["id"]
  readonly actorAccountId: Props["actorAccountId"]
  readonly representedAccountId: Props["representedAccountId"]
  readonly delegationId: Props["delegationId"]
  readonly action: Props["action"]
  readonly comment: Props["comment"]
  readonly decidedAt: Props["decidedAt"]

  constructor(props: Props) {
    this.id = props.id
    this.actorAccountId = props.actorAccountId
    this.representedAccountId = props.representedAccountId
    this.delegationId = props.delegationId
    this.action = props.action
    this.comment = props.comment
    this.decidedAt = props.decidedAt
    Object.freeze(this)
  }

  static create(props: Props): HumanAttestationEntity | InvalidSystemWorkflowError {
    if (
      !Number.isFinite(props.decidedAt.getTime()) ||
      (props.comment !== null && props.comment.length > 4000)
    ) {
      return new InvalidSystemWorkflowError("invalid_shape")
    }

    return (props.actorAccountId === props.representedAccountId) === (props.delegationId === null)
      ? new HumanAttestationEntity(props)
      : new InvalidSystemWorkflowError("attestation_mismatch")
  }
}
