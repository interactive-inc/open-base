import type { Context } from "@open-base/core/lib/database/execution-context"
import type { ApprovedSubmission } from "@open-base/core/approval/workflow/domain/values/approved-submission.value"
import { ConflictError } from "@open-base/core/lib/errors"
import { AttachmentKeyDestructionAdapter } from "@open-base/core/attachment/attachment/infrastructure/adapters/attachment-key-destruction.adapter"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import { sql } from "drizzle-orm"
import { batchGuard } from "@open-base/core/lib/d1/batch-guard"

type Props = Readonly<{
  documents: readonly { attachment_id: string; sha256: string }[]
  approval: ApprovedSubmission
  payload: Readonly<Record<string, string | number>>
}>

/** 業務の消去と同じバッチで、その業務だけに結んだ添付の鍵を破棄する。保全中の一件でもあれば全体を取り消す。 */
export class PrepareApprovedAttachmentDestruction {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const snapshot = JSON.stringify(props.documents)

    if (
      !props.documents.length ||
      !props.approval.matches(props.approval.number, props.payload) ||
      props.payload.documents_hash !== (await toSha256Hex(snapshot))
    ) {
      return new ConflictError("attachment_erasure_approval_invalid")
    }

    return [
      batchGuard(
        this.c.env.DB,
        sql`(SELECT count(*) FROM system_attachments a
        JOIN json_each(${snapshot}) document ON a.id=json_extract(document.value,'$.attachment_id')
        AND a.plaintext_sha256=json_extract(document.value,'$.sha256')
        WHERE a.status IN ('linked','erased') AND a.linked_at IS NOT NULL)=${props.documents.length}`,
      ),
      ...new AttachmentKeyDestructionAdapter(this.c).prepareDestroy({
        attachmentIds: props.documents.map((item) => item.attachment_id),
        erasedAt: this.c.var.revisions.access.now,
      }),
    ]
  }
}
