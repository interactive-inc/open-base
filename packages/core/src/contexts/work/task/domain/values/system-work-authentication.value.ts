import { z } from "zod"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import type { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"

const schema = z.object({
  tokenVersion: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER),
  credentialId: z.string().min(1).max(255).nullable(),
  stepUpGrantId: z.string().min(1).max(255).nullable(),
})

type Props = z.output<typeof schema>

/** 作業を変えた要求の本人確認。どの資格で操作し、直前に再認証したかを版に残す。 */
export class SystemWorkAuthenticationValue {
  readonly tokenVersion

  readonly credentialId

  readonly stepUpGrantId

  private constructor(props: Props) {
    this.tokenVersion = props.tokenVersion
    this.credentialId = props.credentialId
    this.stepUpGrantId = props.stepUpGrantId
    Object.freeze(this)
  }

  static restore(input: Props): SystemWorkAuthenticationValue | SystemWorkItemError {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new SystemWorkItemError("invalid", parsed.error)
    }

    return new SystemWorkAuthenticationValue(parsed.data)
  }

  /** 人は機械の資格を持たず、エージェントは機械の資格だけで操作して再認証をしない。 */
  fits(actor: SystemWorkActorValue): boolean {
    if (actor.isHuman) {
      return this.credentialId === null
    }

    return this.credentialId !== null && this.stepUpGrantId === null
  }

  /** 人が直前に再認証したか。責任者の判断と引き継ぎに求める。 */
  isSteppedUpBy(actor: SystemWorkActorValue): boolean {
    return actor.isHuman && this.stepUpGrantId !== null
  }

  equals(other: SystemWorkAuthenticationValue): boolean {
    return (
      this.tokenVersion === other.tokenVersion &&
      this.credentialId === other.credentialId &&
      this.stepUpGrantId === other.stepUpGrantId
    )
  }
}
