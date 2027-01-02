import { FileAccessAdapter } from "@open-base/core/knowledge/file/infrastructure/adapters/file-access.adapter"
import { fileRevisions as files } from "@open-base/core/database/schema/knowledge/file"
import type { HiddenProjectIds } from "@open-base/core/knowledge/file/domain/values/hidden-project-ids.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"
import { z } from "zod"

/** 版のうち、本体を開くのに使う項目。 */
const revisionSchema = z.object({ attachment_id: z.string(), sha256: z.string() })

type Props = Readonly<{
  /** 本人に見せない案件を選ぶ。案件の決まりは案件の側が持つので、入口が渡す。 */
  hiddenProjectIds: HiddenProjectIds
  fileId: string
  revision: number
  attachmentId: string
  visibleTypes: ReadonlyArray<string>
  latestOnly?: boolean
  /** 配備の保存先と鍵。 */
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  /** HTTP の `Range` の指定。 */
  range: string | undefined
}>

/** ファイルの版の本体を、取り出しを監査に残してから開く。前の版も取り出せる。 */
export class ReadFileAttachment {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const version = await this.c.var.revisions.snapshot(
      files,
      { id: props.fileId, revision: props.revision },
      (value) => revisionSchema.parse(value),
    )

    return new ReadLinkedAttachment(this.c).execute({
      reference: version?.attachment_id === props.attachmentId ? version : undefined,
      audit: {
        targetType: "file",
        targetId: props.fileId,
        revision: props.revision,
        action: "file.attachment.read",
      },
      guards: [
        new FileAccessAdapter(this.c).readGuard(
          props.fileId,
          props.visibleTypes,
          props.revision,
          props.attachmentId,
          props.hiddenProjectIds,
          props.latestOnly,
        ),
      ],
      storage: props.storage,
      range: props.range,
    })
  }
}
