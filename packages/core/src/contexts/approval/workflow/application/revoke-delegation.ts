import type { Context } from "@open-base/core/lib/database/execution-context"
import { NotFoundError } from "@open-base/core/lib/errors"
import type { DelegationRepository } from "@open-base/core/approval/workflow/infrastructure/repositories/delegation.repository"

type Props = Readonly<{
  number: number
  delegatorAccountId: string
  revokedAt: Date
}>

type Deps = Readonly<{
  delegationRepository: DelegationRepository
}>

/** 任せた本人が委任を取り消す。無い委任、ほかの人の委任、もう取り消せない委任は、区別せずに無いものとして断る。 */
export class RevokeDelegation {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const delegation = await this.deps.delegationRepository.findByNumber(props.number)

    if (delegation instanceof Error) {
      return delegation
    }

    const revoked = delegation?.revoke({
      delegatorAccountId: props.delegatorAccountId,
      at: props.revokedAt,
    })

    return revoked === undefined || revoked instanceof Error
      ? new NotFoundError("delegation not found", "delegation_not_found", { cause: revoked })
      : this.deps.delegationRepository.save(revoked)
  }
}
