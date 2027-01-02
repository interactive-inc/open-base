import { ProposalDigestValue } from "@open-base/core/approval/workflow/domain/values/proposal-digest.value"
import { z } from "zod"
import { InvalidSystemWorkflowError } from "@open-base/core/approval/workflow/domain/errors"

const propsSchema = z
  .object({
    proposalVersion: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    proposalDigest: z.custom<ProposalDigestValue["value"]>((value) =>
      ProposalDigestValue.isValid(value),
    ),
    taskKey: z.string().min(1).max(100),
    taskRound: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  })
  .strict()
type Props = Readonly<z.output<typeof propsSchema>>

/** 利用者が確認した提案版と判断段階を、現在の処理対象へ結び付ける。 */
export class SystemDecisionTargetValue {
  readonly proposalVersion
  readonly proposalDigest
  readonly taskKey
  readonly taskRound

  private constructor(props: Props) {
    this.proposalVersion = props.proposalVersion
    this.proposalDigest = props.proposalDigest
    this.taskKey = props.taskKey
    this.taskRound = props.taskRound
    Object.freeze(this)
  }

  static create(input: unknown): SystemDecisionTargetValue | InvalidSystemWorkflowError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidSystemWorkflowError("invalid_shape", { cause: parsed.error })
    }

    return new SystemDecisionTargetValue(parsed.data)
  }

  equals(other: SystemDecisionTargetValue): boolean {
    return (
      this.proposalVersion === other.proposalVersion &&
      this.proposalDigest === other.proposalDigest &&
      this.taskKey === other.taskKey &&
      this.taskRound === other.taskRound
    )
  }
}
