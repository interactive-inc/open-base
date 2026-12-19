import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import { SystemAuditEventRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-event.repository"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"

type Context = SystemD1Context

/** 外部Identity login拒否をSystem監査へfail-closedで記録する。 */
export class SystemIdentityLoginAuditAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async recordDenied(reasonCode: string, occurredAt: Date): Promise<null | Error> {
    const event = SystemAuditEventEntity.create({
      actorAccountId: null,
      action: SYSTEM_AUDIT_ACTIONS.authSessionIdentityLoginDenied,
      targetType: "session",
      targetId: null,
      outcome: "denied",
      reasonCode,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt,
    })
    if (event instanceof Error) return event

    const appended = await new SystemAuditEventRepository(this.c).append(event)

    return appended instanceof Error ? appended : null
  }
}
