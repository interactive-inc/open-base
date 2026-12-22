import type { Context } from "@open-base/core/lib/database/execution-context"
import { AttachmentPreservationRepository } from "@open-base/core/system/attachment/infrastructure/repositories/attachments/attachment-preservation.repository"
import type { AttachmentPreservationEntity } from "@open-base/core/system/attachment/domain/entities/attachment-preservation.entity"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"

type Authorization = Parameters<AttachmentPreservationRepository["withAuthorization"]>[0]

/** 保全の参照と保存に、入口が確かめた権限と再認証の再検査を結び付ける。 */
export class OpenAuthorizedPreservations {
  constructor(
    private readonly c: Context,
    private readonly authorization: Authorization,
  ) {
    Object.freeze(this)
  }

  find(id: string) {
    return new AttachmentPreservationRepository(this.c).find(this.authorization, id)
  }

  write(preservation: AttachmentPreservationEntity, audit: SystemAuditEventProps) {
    return new AttachmentPreservationRepository(this.c).write(
      this.authorization,
      preservation,
      audit,
    )
  }
}
