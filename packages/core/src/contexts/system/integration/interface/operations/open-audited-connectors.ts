import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemConnectorRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-connector.repository"
import type { SystemConnectorEntity } from "@open-base/core/system/integration/domain/entities/system-connector.entity"

/** Connectorの作成を、入口が作った監査の文と同じバッチで保存する。 */
export class OpenAuditedConnectors {
  constructor(
    private readonly c: Context,
    private readonly auditStatements: ReadonlyArray<D1PreparedStatement>,
  ) {
    Object.freeze(this)
  }

  write(connector: SystemConnectorEntity) {
    return new SystemConnectorRepository(this.c).write(connector, this.auditStatements)
  }
}
