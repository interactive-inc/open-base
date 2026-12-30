import { hasUniqueKeys } from "@open-base/core/lib/utils"
import { z } from "zod"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"
import { SystemWorkDigestValue } from "@open-base/core/work/task/domain/values/system-work-digest.value"

const schema = z.object({
  summary: z
    .string()
    .trim()
    .min(1)
    .max(10000)
    .transform((value) => value.replaceAll(/(?<!\r)\r+\n/g, "\n")),
  evidence: z
    .array(
      z
        .strictObject({
          attachmentId: z.string().min(1).max(64),
          sha256: z.string().regex(/^[0-9a-f]{64}$/),
        })
        .readonly(),
    )
    .refine((items) => hasUniqueKeys(items, (item) => item.attachmentId))
    .transform((items) =>
      items.toSorted((left, right) =>
        left.attachmentId < right.attachmentId
          ? -1
          : left.attachmentId > right.attachmentId
            ? 1
            : 0,
      ),
    )
    .readonly(),
  id: z.uuid().lowercase(),
  digest: z.string().regex(/^[0-9a-f]{64}$/),
  submittedAt: z.iso.datetime().transform((value) => new Date(value).toISOString()),
  submittedBy: z.custom<SystemWorkActorValue>((value) => value instanceof SystemWorkActorValue),
})

type Props = z.output<typeof schema>

/** 成果を何に対して出したか。依頼の内容が違えば、同じ成果でも要約値が変わる。 */
type Request = Readonly<{ id: string; acceptanceCriteria: string; instructions: string }>

/** 担当者が出した一つの成果。確認する人が見た成果と承認する成果を、要約値で一致させる。 */
export class SystemWorkResultValue {
  readonly summary

  readonly evidence

  readonly id

  readonly digest

  readonly submittedAt

  readonly submittedBy

  private constructor(props: Props) {
    this.summary = props.summary
    this.evidence = props.evidence
    this.id = props.id
    this.digest = props.digest
    this.submittedAt = props.submittedAt
    this.submittedBy = props.submittedBy
    Object.freeze(this)
  }

  static restore(input: Props): SystemWorkResultValue | SystemWorkItemError {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new SystemWorkItemError("invalid", parsed.error)
    }

    return new SystemWorkResultValue(parsed.data)
  }

  /** 依頼に対する成果を出し、対象と内容を要約値で固定する。 */
  static async submit(
    request: Request,
    input: Omit<Props, "digest">,
  ): Promise<SystemWorkResultValue | SystemWorkItemError> {
    const digest = await SystemWorkResultValue.digestOf(request, input)

    if (digest instanceof Error) {
      return digest
    }

    return SystemWorkResultValue.restore({
      summary: input.summary,
      evidence: input.evidence,
      id: input.id,
      digest: digest.toString(),
      submittedAt: input.submittedAt,
      submittedBy: input.submittedBy,
    })
  }

  /** 保存した要約値が、依頼と成果の内容に合っているか。 */
  async isFor(request: Request): Promise<boolean> {
    const digest = await SystemWorkResultValue.digestOf(request, this)

    return digest instanceof SystemWorkDigestValue && digest.toString() === this.digest
  }

  /** 確認した人が見た成果と同じか。出し直した成果への承認を防ぐ。 */
  isReviewedAs(reviewed: Readonly<{ resultId: string; resultDigest: string }>): boolean {
    return this.id === reviewed.resultId && this.digest === reviewed.resultDigest
  }

  private static digestOf(
    request: Request,
    content: Readonly<Pick<Props, "id" | "summary" | "evidence">>,
  ): Promise<SystemWorkDigestValue | SystemWorkItemError> {
    return SystemWorkDigestValue.create({
      workItemId: request.id,
      acceptanceCriteria: request.acceptanceCriteria,
      instructions: request.instructions,
      resultId: content.id,
      summary: content.summary,
      evidence: content.evidence,
    })
  }
}
