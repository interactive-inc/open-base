import type { Context } from "@open-base/core/lib/database/execution-context"
import { RecordSourceFreezeRepository } from "@open-base/core/system/record/infrastructure/repositories/records/record-source-freeze.repository"
import type { RecordSourceFreezeEntity } from "@open-base/core/system/record/domain/entities/record-source-freeze.entity"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"

type Authorization = Parameters<RecordSourceFreezeRepository["withAuthorization"]>[0]

/** 書込み停止の参照と保存に、入口が確かめた権限と再認証の再検査を結び付ける。 */
export class OpenAuthorizedSourceFreezes {
  constructor(
    private readonly c: Context,
    private readonly authorization: Authorization,
  ) {
    Object.freeze(this)
  }

  find(id: string) {
    return new RecordSourceFreezeRepository(this.c).find(this.authorization, id)
  }

  write(
    freeze: RecordSourceFreezeEntity,
    audit: SystemAuditEventProps,
    previous: RecordSourceFreezeEntity | null,
  ) {
    return new RecordSourceFreezeRepository(this.c).write(
      this.authorization,
      freeze,
      audit,
      previous,
    )
  }
}
