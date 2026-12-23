import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"

type Props = Readonly<{
  attachmentId: string
  afterId: string
  limit: number
  assertions: ReadonlyArray<D1PreparedStatement>
}>

/** 一つの添付の保全を、資格の再検査と同じbatchで識別子の順に読む。 */
export class ListAttachmentPreservations {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new AttachmentPreservationRepository(this.c).findMany(
      { assertions: props.assertions },
      props.attachmentId,
      props.afterId,
      props.limit,
    )
  }
}
