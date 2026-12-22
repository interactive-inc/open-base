import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import {
  type ProposalDigest,
  proposalDigestSchema,
} from "@open-base/core/system/workflow/lib/cases/system-case-reference"
import {
  type HumanAttestationId,
  humanAttestationIdSchema,
} from "@open-base/core/system/workflow/lib/cases/human-attestation-id"
import {
  type SystemCaseId,
  systemCaseIdSchema,
} from "@open-base/core/system/workflow/lib/cases/system-case"
import { z } from "zod"

const propsSchema = z
  .object({
    id: humanAttestationIdSchema,
    caseId: systemCaseIdSchema,
    taskKey: z.string().min(1).max(100),
    round: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    actorAccountId: zAccountId,
    representedAccountId: zAccountId,
    delegationId: z.string().min(1).max(255).nullable(),
    action: z.enum(["approve", "reject", "return"]),
    proposalDigest: proposalDigestSchema,
    comment: z.string().max(4000).nullable(),
    decidedAt: z.date(),
  })
  .strict()

type Props = z.output<typeof propsSchema>

/** 人間が特定の提案digestへ行った、後から対象を差し替えられない判断証明。 */
export class HumanAttestationEntity {
  readonly id: HumanAttestationId
  readonly caseId: SystemCaseId
  readonly taskKey: string
  readonly round: number
  readonly actorAccountId: AccountId
  readonly representedAccountId: AccountId
  readonly delegationId: string | null
  readonly action: "approve" | "reject" | "return"
  readonly proposalDigest: ProposalDigest
  readonly comment: string | null
  readonly #decidedAtEpochMilliseconds: number

  private constructor(props: Props) {
    this.id = props.id
    this.caseId = props.caseId
    this.taskKey = props.taskKey
    this.round = props.round
    this.actorAccountId = props.actorAccountId
    this.representedAccountId = props.representedAccountId
    this.delegationId = props.delegationId
    this.action = props.action
    this.proposalDigest = props.proposalDigest
    this.comment = props.comment
    this.#decidedAtEpochMilliseconds = props.decidedAt.getTime()
    Object.freeze(this)
  }

  static create(input: unknown): HumanAttestationEntity | InvalidSystemWorkflowError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidSystemWorkflowError("invalid_shape", parsed.error)
    }

    if (
      parsed.data.actorAccountId !== parsed.data.representedAccountId &&
      parsed.data.delegationId === null
    ) {
      return new InvalidSystemWorkflowError("attestation_mismatch")
    }

    if (
      parsed.data.actorAccountId === parsed.data.representedAccountId &&
      parsed.data.delegationId !== null
    ) {
      return new InvalidSystemWorkflowError("attestation_mismatch")
    }

    return new HumanAttestationEntity(parsed.data)
  }

  get decidedAt(): Date {
    return new Date(this.#decidedAtEpochMilliseconds)
  }
}
