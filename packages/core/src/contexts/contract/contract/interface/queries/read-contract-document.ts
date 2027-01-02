import { contractCatalogRevisions } from "@open-base/core/database/schema/contract/contract"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"
import { z } from "zod"

/** 版のうち、原本を開くのに使う項目。 */
const revisionSchema = z.object({
  documents: z.array(z.object({ attachment_id: z.string(), sha256: z.string() })),
})

type Props = Readonly<{
  contractId: string
  revision: number
  attachmentId: string
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/** 契約の版が指す原本を、取り出しを監査に残してから開く。 */
export class ReadContractDocument {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const contract = await this.c.var.revisions.snapshot(
      contractCatalogRevisions,
      { id: props.contractId, revision: props.revision },
      (value) => revisionSchema.parse(value),
    )

    return new ReadLinkedAttachment(this.c).execute({
      reference: contract?.documents.find((item) => item.attachment_id === props.attachmentId),
      audit: {
        targetType: "contract",
        targetId: props.contractId,
        revision: props.revision,
        action: "contract.document.read",
      },
      storage: props.storage,
      range: props.range,
    })
  }
}
