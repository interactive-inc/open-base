import { signatureRevisions as signatures } from "@open-base/core/database/schema/contract/signature"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"
import { z } from "zod"

/** 版のうち、書類を開くのに使う項目。 */
const revisionSchema = z.object({
  documents: z.array(z.object({ attachment_id: z.string(), sha256: z.string() })),
})

type Props = Readonly<{
  signatureId: string
  revision: number
  attachmentId: string
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/** 署名の記録の版が指す書類を、取り出しを監査に残してから開く。 */
export class ReadSignatureDocument {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const signature = await this.c.var.revisions.snapshot(
      signatures,
      { id: props.signatureId, revision: props.revision },
      (value) => revisionSchema.parse(value),
    )

    return new ReadLinkedAttachment(this.c).execute({
      reference: signature?.documents.find((item) => item.attachment_id === props.attachmentId),
      audit: {
        targetType: "signature",
        targetId: props.signatureId,
        revision: props.revision,
        action: "signature.document.read",
      },
      storage: props.storage,
      range: props.range,
    })
  }
}
