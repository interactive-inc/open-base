import type { Context } from "@open-base/core/lib/database/execution-context"
import type { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { DelegationEntity } from "@open-base/core/approval/workflow/domain/entities/delegation.entity"
import type { ProcedureKeyValue } from "@open-base/core/approval/workflow/domain/values/procedure-key.value"
import type { DelegationRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/delegation.repository"

type Props = Readonly<{
  delegatorAccountId: AccountIdValue["value"]
  delegateAccountId: AccountIdValue["value"]
  /** 効く手続き。null なら手続きで限らない。 */
  procedureKey: ProcedureKeyValue["value"] | null
  /** 効く案件の対象と版。省くと案件で限らない。 */
  subject?: NonNullable<DelegationEntity["subject"]>
  pendingTask?: DelegationEntity["pendingTask"]
  startsAt: Date
  endsAt: Date
  createdAt: Date
}>

type Deps = Readonly<{
  delegationRepository: DelegationRepository
}>

/** 自分の判断を、期間と範囲を決めて別の人に任せる。 */
export class CreateDelegation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const delegation = DelegationEntity.create({
      id: this.c.var.uuid(),
      delegatorAccountId: props.delegatorAccountId,
      delegateAccountId: props.delegateAccountId,
      procedureKey: props.procedureKey,
      subject: props.subject ?? null,
      pendingTask: props.pendingTask,
      startsAt: props.startsAt,
      endsAt: props.endsAt,
      createdAt: props.createdAt,
    })

    return delegation instanceof Error
      ? delegation
      : this.deps.delegationRepository.save(delegation)
  }
}
