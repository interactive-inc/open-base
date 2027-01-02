import {
  resolutionMinutesRevisions as minutes,
  resolutionMinutesSignatures as signatures,
} from "@open-base/core/database/schema/governance/resolution"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadLinkedAttachment } from "@open-base/core/attachment/attachment/interface/queries/read-linked-attachment"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { sql } from "drizzle-orm"
import { z } from "zod"

const attachment = z.object({ attachment_id: z.string(), sha256: z.string() })
const version = z.object({
  status: z.enum(["draft", "confirmed"]),
  original: attachment.nullable(),
})

type Props = Readonly<{
  meetingId: string
  revision: number
  attachmentId: string
  storage: Readonly<{ env: Readonly<{ ATTACHMENTS?: R2Bucket; ATTACHMENT_KEKS?: string }> }>
  range: string | undefined
}>

/** 議事録の原本か、その版の署名の検証資料を開く。確定版の署名は直前の下書きに対して行っている。 */
export class ReadMinutesDocument {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const record = await this.c.var.revisions.snapshot(
      minutes,
      { id: props.meetingId, revision: props.revision },
      (value) => version.parse(value),
    )

    const reference =
      record?.original?.attachment_id === props.attachmentId
        ? record.original
        : record
          ? await this.verification(
              props,
              record.status === "confirmed" ? props.revision - 1 : props.revision,
            )
          : undefined

    return new ReadLinkedAttachment(this.c).execute({
      reference,
      audit: {
        targetType: "resolution_minutes",
        targetId: props.meetingId,
        revision: props.revision,
        action: "resolution_minutes.document.read",
      },
      storage: props.storage,
      range: props.range,
    })
  }

  private async verification(props: Props, draft: number) {
    const rows = await this.c.env.DB.batch<{ verification: string }>([
      toD1Statement(
        this.c.env.DB,
        sql`SELECT json_extract(snapshot_json,'$.verification') AS verification
        FROM ${signatures} WHERE json_extract(snapshot_json,'$.meeting_id')=${props.meetingId}
        AND json_extract(snapshot_json,'$.minutes_revision')=${draft}
        AND json_extract(snapshot_json,'$.verification.attachment_id')=${props.attachmentId} LIMIT 1`,
      ),
      ...this.c.var.revisions.access.guards,
    ])

    const result = rows[0]?.results[0]

    return result ? attachment.parse(JSON.parse(result.verification)) : undefined
  }
}
