import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import type { ExecutionGrantValue } from "@open-base/core/system/workflow/domain/values/execution-grant.value"

type Props = Readonly<{ grant: ExecutionGrantValue; usedAt: Date | null }>

/** 承認済み提案digestにだけ使える、期限付きかつ一回限りのSystem実行許可。 */
export class ExecutionAuthorizationEntity {
  readonly grant: ExecutionGrantValue
  readonly #usedAtEpochMilliseconds: number | null

  private constructor(props: Props) {
    this.grant = props.grant
    this.#usedAtEpochMilliseconds = props.usedAt?.getTime() ?? null
    Object.freeze(this)
  }

  /** 渡された許可を、まだ使っていないものとして扱う。使った記録は保存先の版照合で一度に絞る。 */
  static create(grant: ExecutionGrantValue): ExecutionAuthorizationEntity {
    return new ExecutionAuthorizationEntity({ grant, usedAt: null })
  }

  get usedAt(): Date | null {
    return this.#usedAtEpochMilliseconds === null ? null : new Date(this.#usedAtEpochMilliseconds)
  }

  use(proposalDigest: string, at: Date): ExecutionAuthorizationEntity | InvalidSystemWorkflowError {
    if (this.#usedAtEpochMilliseconds !== null) {
      return new InvalidSystemWorkflowError("authorization_already_used")
    }

    if (proposalDigest !== this.grant.proposalDigest) {
      return new InvalidSystemWorkflowError("proposal_digest_mismatch")
    }

    const atEpochMilliseconds = at.getTime()

    if (
      !Number.isFinite(atEpochMilliseconds) ||
      atEpochMilliseconds < this.grant.grantedAt.getTime()
    ) {
      return new InvalidSystemWorkflowError("invalid_chronology")
    }

    if (atEpochMilliseconds >= this.grant.expiresAt.getTime()) {
      return new InvalidSystemWorkflowError("authorization_expired")
    }

    return new ExecutionAuthorizationEntity({ grant: this.grant, usedAt: at })
  }
}
