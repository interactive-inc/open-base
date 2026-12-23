import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"
import type { AttachmentPreservationSnapshot } from "@open-base/core/system/attachment/lib/attachments/attachment-preservation-snapshot"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"

type Props = Readonly<{
  preservation: AttachmentPreservationSnapshot
  audit: SystemAuditEventProps
  assertions: ReadonlyArray<D1PreparedStatement>
}>

/** 添付の保全を、呼び出し側の保存と同じbatchに入れる文にする。 */
export class PrepareAttachmentPreservation {
  constructor(private readonly c: Context) {}

  execute(props: Props) {
    return new AttachmentPreservationRepository(this.c).prepareWrite(
      { assertions: props.assertions },
      props.preservation,
      props.audit,
    )
  }
}
