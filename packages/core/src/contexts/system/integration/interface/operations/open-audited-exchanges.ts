import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemIntegrationExchangeRepository } from "@open-base/core/system/integration/infrastructure/repositories/integration/system-integration-exchange.repository"
import type { IntegrationExchangeEntity } from "@open-base/core/system/integration/domain/entities/integration-exchange.entity"

/** 外部交換の開始と更新を、入口が作った監査の文と同じバッチで保存する。 */
export class OpenAuditedExchanges {
  constructor(
    private readonly c: Context,
    private readonly auditStatements: ReadonlyArray<D1PreparedStatement>,
  ) {
    Object.freeze(this)
  }

  write(exchange: IntegrationExchangeEntity, expected: IntegrationExchangeEntity | null) {
    return new SystemIntegrationExchangeRepository(this.c).write(
      exchange,
      expected,
      this.auditStatements,
    )
  }
}
