import { DelegationWindowValue } from "@open-base/core/approval/workflow/domain/values/delegation-window.value"
import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import type { WorkflowCaseEntity } from "@open-base/core/approval/workflow/domain/entities/workflow-case.entity"
import { InvalidSystemWorkflowError } from "@open-base/core/approval/workflow/domain/errors"
import type { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"

type Props = Readonly<{
  /** 保存したときに振る番号。まだ保存していなければ null。 */
  number: number | null
  id: string
  delegatorAccountId: AccountIdValue["value"]
  delegateAccountId: AccountIdValue["value"]
  /** 効く手続き。null なら手続きで限らない。 */
  procedureKey: ProcedureKeyValue["value"] | null
  /**
   * 効く案件の対象と、その版。null なら案件で限らない。手続きと両方を渡すと、どちらにも合う判断だけに効く。
   */
  subject: WorkflowCaseEntity["subject"] | null
  /** 申請を指定して委任するとき、保存まで変わってはいけない判断段階。委任の範囲そのものは対象の版で決める。 */
  pendingTask?: Readonly<{ caseId: string; key: string; round: number }>
  startsAt: Date
  /** この時刻からは効かない。 */
  endsAt: Date
  createdAt: Date
  revokedAt: Date | null
}>

/** 自分の判断を、期間と範囲を決めて別の人に任せる委任。資格そのものは移さず、取り消しのほかは後から変えない。 */
export class DelegationEntity {
  readonly number: Props["number"]
  readonly id: Props["id"]
  readonly delegatorAccountId: Props["delegatorAccountId"]
  readonly delegateAccountId: Props["delegateAccountId"]
  readonly procedureKey: Props["procedureKey"]
  readonly subject: Props["subject"]
  readonly pendingTask: Props["pendingTask"]
  readonly startsAt: Props["startsAt"]
  readonly endsAt: Props["endsAt"]
  readonly createdAt: Props["createdAt"]
  readonly revokedAt: Props["revokedAt"]

  constructor(props: Props) {
    this.number = props.number
    this.id = props.id
    this.delegatorAccountId = props.delegatorAccountId
    this.delegateAccountId = props.delegateAccountId
    this.procedureKey = props.procedureKey
    this.subject = props.subject
    this.pendingTask = props.pendingTask
    this.startsAt = props.startsAt
    this.endsAt = props.endsAt
    this.createdAt = props.createdAt
    this.revokedAt = props.revokedAt
    Object.freeze(this)
  }

  static create(
    props: Omit<Props, "number" | "revokedAt">,
  ): DelegationEntity | InvalidSystemWorkflowError {
    if (
      props.delegatorAccountId === props.delegateAccountId ||
      (props.pendingTask !== undefined && (props.subject === null || props.procedureKey === null))
    ) {
      return new InvalidSystemWorkflowError("invalid_shape")
    }

    return new DelegationWindowValue({
      createdAt: props.createdAt.getTime(),
      startsAt: props.startsAt.getTime(),
      endsAt: props.endsAt.getTime(),
    }).valid
      ? new DelegationEntity({ ...props, number: null, revokedAt: null })
      : new InvalidSystemWorkflowError("invalid_chronology")
  }

  /** 任せた本人が、終わりまでの間に一度だけ取り消せる。 */
  canRevoke(props: Readonly<{ delegatorAccountId: string; at: Date }>): boolean {
    return (
      props.delegatorAccountId === this.delegatorAccountId &&
      this.revokedAt === null &&
      props.at >= this.createdAt &&
      props.at <= this.endsAt
    )
  }

  revoke(
    props: Readonly<{ delegatorAccountId: string; at: Date }>,
  ): DelegationEntity | InvalidSystemWorkflowError {
    return this.canRevoke(props)
      ? new DelegationEntity({ ...this, revokedAt: props.at })
      : new InvalidSystemWorkflowError("invalid_transition")
  }
}
