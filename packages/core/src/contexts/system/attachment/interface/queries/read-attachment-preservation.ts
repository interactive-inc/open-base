import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"

type Props = Readonly<{
  preservationId: string
  assertions: ReadonlyArray<D1PreparedStatement>
}>

/** 添付の保全を、資格の再検査と同じbatchで一つ読む。 */
export class ReadAttachmentPreservation {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new AttachmentPreservationRepository(this.c).find(
      { assertions: props.assertions },
      props.preservationId,
    )
  }
}
