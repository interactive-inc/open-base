import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { z } from "zod"

/** 添付DEKの破棄を申請する範囲。個別の添付か、Accountが所有する添付の全体を指す。 */
const scopeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("attachment"), attachmentId: z.string().min(1).max(64) }),
  z.strictObject({ kind: z.literal("account"), accountId: z.string().min(1).max(255) }),
])

const attachmentIdsSchema = z
  .array(z.string().min(1).max(64))
  .max(1000)
  .refine(
    (ids) => ids.every((id, index) => index === 0 || (ids[index - 1] ?? "") < id),
    "attachment ids must be sorted and unique",
  )

/** 承認手続へ固定する消去申請の本文。承認digestはこの本文全体から計算される。 */
const bodySchema = z.strictObject({
  operation: z.literal("system.attachment.erase"),
  requestId: z.uuid(),
  scope: scopeSchema,
  reason: z.string().trim().min(1).max(1000),
  requestedByAccountId: z.string().min(1).max(255),
  requestedAt: z.iso.datetime(),
  targetAttachmentIds: attachmentIdsSchema.refine((ids) => ids.length > 0),
  preservedAttachmentIds: attachmentIdsSchema,
})

type Props = Readonly<{ body: z.output<typeof bodySchema> }>

/**
 * 添付DEKの破棄申請。申請時に破棄対象の添付を固定し、承認digestの対象にする。
 * 申請後に増えた添付は含めず、別の申請を要求する。保全中の添付は対象から外して記録する。
 */
export class AttachmentErasureRequestValue {
  static readonly ATTACHMENT_ERASURE_OPERATION_KEY = "system.attachment.erase"

  readonly body: Props["body"]

  private constructor(props: Props) {
    this.body = props.body

    Object.freeze(this)
  }

  static create(
    input: Omit<Props["body"], "operation" | "targetAttachmentIds" | "preservedAttachmentIds"> &
      Readonly<{
        targetAttachmentIds: ReadonlyArray<string>
        preservedAttachmentIds: ReadonlyArray<string>
      }>,
  ): AttachmentErasureRequestValue | SystemAttachmentError {
    return AttachmentErasureRequestValue.restore({
      ...input,
      operation: AttachmentErasureRequestValue.ATTACHMENT_ERASURE_OPERATION_KEY,
      targetAttachmentIds: [...new Set(input.targetAttachmentIds)].sort(),
      preservedAttachmentIds: [...new Set(input.preservedAttachmentIds)].sort(),
    })
  }

  /** 対象の添付を調べる前に、申請された範囲の書式を確かめる。範囲でなければ null。 */
  static parseScope(input: unknown): Props["body"]["scope"] | null {
    const parsed = scopeSchema.safeParse(input)

    return parsed.success ? parsed.data : null
  }

  /** 申請の本文のJSONから復元する。JSONでも本文でもなければ誤りを返す。 */
  static fromJson(json: string): AttachmentErasureRequestValue | SystemAttachmentError {
    try {
      return AttachmentErasureRequestValue.restore(JSON.parse(json))
    } catch (cause) {
      return AttachmentErasureRequestValue.invalid(cause)
    }
  }

  private static restore(input: unknown): AttachmentErasureRequestValue | SystemAttachmentError {
    const parsed = bodySchema.safeParse(input)

    return parsed.success
      ? new AttachmentErasureRequestValue({ body: parsed.data })
      : AttachmentErasureRequestValue.invalid(parsed.error)
  }

  private static invalid(cause: unknown): SystemAttachmentError {
    return new SystemAttachmentError(
      "validation",
      "attachment_erasure_request_invalid",
      "消去申請の内容が不正です",
      { cause },
    )
  }
}
