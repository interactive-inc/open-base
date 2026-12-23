import { SystemCaseIdValue } from "@open-base/core/system/workflow/domain/values/system-case-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import { InvalidSystemWorkflowError } from "@open-base/core/system/workflow/domain/errors"
import { ProposalDigestValue } from "@open-base/core/system/workflow/domain/values/proposal-digest.value"
import { z } from "zod"

const propsSchema = z
  .object({
    id: z.uuid(),
    caseId: z.custom<SystemCaseIdValue["value"]>((value) => SystemCaseIdValue.isValid(value)),
    operationKey: z.string().min(1).max(100),
    proposalDigest: z.custom<ProposalDigestValue["value"]>((value) =>
      ProposalDigestValue.isValid(value),
    ),
    grantedToAccountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
    grantedAt: z.date(),
    expiresAt: z.date(),
  })
  .strict()

type Props = z.output<typeof propsSchema>

/** 承認済みの提案の実行を任せる許可。別の業務へ渡す値なので、使った記録はここに持たない。 */
export class ExecutionGrantValue {
  readonly id: Props["id"]
  readonly caseId: SystemCaseIdValue["value"]
  readonly operationKey: string
  readonly proposalDigest: ProposalDigestValue["value"]
  readonly grantedToAccountId: AccountIdValue["value"]
  readonly #grantedAtEpochMilliseconds: number
  readonly #expiresAtEpochMilliseconds: number

  private constructor(props: Props) {
    this.id = props.id
    this.caseId = props.caseId
    this.operationKey = props.operationKey
    this.proposalDigest = props.proposalDigest
    this.grantedToAccountId = props.grantedToAccountId
    this.#grantedAtEpochMilliseconds = props.grantedAt.getTime()
    this.#expiresAtEpochMilliseconds = props.expiresAt.getTime()
    Object.freeze(this)
  }

  static create(input: unknown): ExecutionGrantValue | InvalidSystemWorkflowError {
    const parsed = propsSchema.safeParse(input)

    if (!parsed.success) {
      return new InvalidSystemWorkflowError("invalid_shape", parsed.error)
    }

    if (parsed.data.expiresAt.getTime() <= parsed.data.grantedAt.getTime()) {
      return new InvalidSystemWorkflowError("invalid_chronology")
    }

    return new ExecutionGrantValue(parsed.data)
  }

  /**
   * 同じ案件の実行の再送が同じ実行許可を指すよう、操作と案件から決まる UUID（RFC 9562 の version 8）を作る。
   * SHA-256 の先頭 122 bit を使い、version と variant の bit だけを固定する。
   */
  static async deriveId(operation: string, caseId: string): Promise<string> {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(`${operation}\u0000${caseId}`),
    )

    const hex = [...new Uint8Array(digest)]
      .slice(0, 16)
      .map((byte) => byte.toString(16).padStart(2, "0"))
      .join("")

    const variant = ((Number.parseInt(hex.charAt(16), 16) & 0x3) | 0x8).toString(16)

    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-${variant}${hex.slice(17, 20)}-${hex.slice(20, 32)}`
  }

  get grantedAt(): Date {
    return new Date(this.#grantedAtEpochMilliseconds)
  }

  get expiresAt(): Date {
    return new Date(this.#expiresAtEpochMilliseconds)
  }
}
