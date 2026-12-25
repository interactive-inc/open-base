import { journalEntryRevisions } from "@open-base/core/database/schema/accounting/journal"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/system/attachment/interface/queries/read-linked-attachment"
import { z } from "zod"

/** 版のうち、証憑を開くのに使う項目。 */
const revisionSchema = z.object({
  evidence: z.array(z.object({ attachment_id: z.string(), sha256: z.string() })),
})

type Props = Readonly<{
  entryId: string
  revision: number
  attachmentId: string
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/** 仕訳の版が指す証憑を、取り出しを監査に残してから開く。経費から作った仕訳は、経費と同じ証憑を指す。 */
export class ReadJournalEntryEvidence {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const entry = await this.c.var.revisions.snapshot(
      journalEntryRevisions,
      { id: props.entryId, revision: props.revision },
      (value) => revisionSchema.parse(value),
    )

    return new ReadLinkedAttachment(this.c).execute({
      reference: entry?.evidence.find((item) => item.attachment_id === props.attachmentId),
      audit: {
        targetType: "journal_entry",
        targetId: props.entryId,
        revision: props.revision,
        action: "journal_entry.evidence.read",
      },
      storage: props.storage,
      range: props.range,
    })
  }
}
