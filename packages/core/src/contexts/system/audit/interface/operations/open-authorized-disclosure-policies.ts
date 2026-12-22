import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemAuditDisclosurePolicyRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-disclosure-policy.repository"
import type { SystemAuditDisclosurePolicyEntity } from "@open-base/core/system/audit/domain/entities/system-audit-disclosure-policy.entity"

type Authorization = Parameters<SystemAuditDisclosurePolicyRepository["withAuthorization"]>[0]

/** 開示条件の参照と公開に、入口が確かめた権限と再認証の再検査を結び付ける。 */
export class OpenAuthorizedDisclosurePolicies {
  constructor(
    private readonly c: Context,
    private readonly authorization: Authorization,
  ) {
    Object.freeze(this)
  }

  findCommand(commandId: string) {
    return new SystemAuditDisclosurePolicyRepository(this.c).findCommand(
      this.authorization,
      commandId,
    )
  }

  findCurrent(scope: string) {
    return new SystemAuditDisclosurePolicyRepository(this.c).findCurrent(this.authorization, scope)
  }

  append(
    policy: SystemAuditDisclosurePolicyEntity,
    before: SystemAuditDisclosurePolicyEntity | null,
  ) {
    return new SystemAuditDisclosurePolicyRepository(this.c).append(
      this.authorization,
      policy,
      before,
    )
  }
}
