import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  type ApplicationError,
  ConflictError,
  ForbiddenError,
  UnexpectedError,
} from "@open-base/core/lib/errors"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/system-read-authentication"
import type { SystemProposalView } from "@open-base/core/system/workflow/domain/values/system-proposal-view.value"
import { RequireSystemCaseAccess } from "@open-base/core/system/workflow/interface/queries/require-system-case-access"
import { SystemProposals } from "@open-base/core/system/workflow/interface/queries/system-proposals"

type Props = Readonly<{
  proposal: SystemProposalView
  authentication: SystemReadAuthentication
  taskKey: string
  taskRound: number
  comment: string | null
  decidedAt: Date
}>

/**
 * 同じ本人が同じTaskへ同じ内容で記録した承認の再送かを答える。
 * 再送なら、本人の資格、案件の読取条件、案件の状態が今も変わっていないことを確かめてから true を返す。
 */
export class IsApprovalReplayed {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<boolean | ApplicationError> {
    const proposals = new SystemProposals(this.c)
    const attestations = await proposals.listAttestations(props.proposal.caseId)

    if (attestations instanceof Error) {
      return new UnexpectedError("failed to verify original decision", { cause: attestations })
    }

    const isRecorded = attestations.some(
      (attestation) =>
        attestation.actorAccountId === props.authentication.accountId &&
        attestation.taskKey === props.taskKey &&
        attestation.round === props.taskRound &&
        attestation.action === "approve" &&
        attestation.comment === props.comment,
    )

    if (!isRecorded) {
      return false
    }

    const proof = await new AuthorizeSystemRead(this.c).execute({
      authentication: props.authentication,
      at: props.decidedAt,
    })

    if (proof instanceof Error) {
      return new UnexpectedError("failed to verify replay authorization", { cause: proof })
    }

    if (proof === null) {
      return new ForbiddenError("replay authorization changed", "forbidden")
    }

    const guard = await new RequireSystemCaseAccess(this.c).prepare({
      caseId: props.proposal.caseId,
      accountId: props.authentication.accountId,
      at: props.decidedAt,
    })

    if (guard instanceof Error) {
      return new UnexpectedError("failed to prepare replay guard", { cause: guard })
    }

    const latest = await proposals.findByNumber({}, props.proposal.number)

    if (latest instanceof Error) {
      return new UnexpectedError("failed to verify replay target", { cause: latest })
    }

    if (
      latest === null ||
      latest.proposalId !== props.proposal.proposalId ||
      latest.status !== props.proposal.status ||
      latest.currentTaskKey !== props.proposal.currentTaskKey ||
      latest.currentTaskRound !== props.proposal.currentTaskRound
    ) {
      return new ConflictError("application decision target changed", "decision_target_changed")
    }

    const now = new Date(this.c.env.NOW ?? Date.now())
    const assertions = proof.assertions(now)

    if (assertions instanceof Error) {
      return new ForbiddenError("replay authorization changed", "forbidden")
    }

    try {
      const verified = await this.c.env.DB.batch([...assertions, guard(now)])

      if (verified.length !== assertions.length + 1 || verified.some((result) => !result.success)) {
        return new ConflictError("application decision target changed", "decision_target_changed")
      }
    } catch (cause) {
      return new ConflictError("application decision target changed", "decision_target_changed", {
        cause,
      })
    }

    return true
  }
}
