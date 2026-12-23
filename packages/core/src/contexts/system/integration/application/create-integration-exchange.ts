import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import type { SystemIntegrationExchangeRepository } from "@open-base/core/system/integration/infrastructure/repositories/system-integration-exchange.repository"
import type { IntegrationAuditEffect } from "@open-base/core/system/integration/lib/integration-audit-effect"
import { IntegrationExchangeEntity } from "@open-base/core/system/integration/domain/entities/integration-exchange.entity"

type Deps = Readonly<{ exchanges: SystemIntegrationExchangeRepository }>

type Props = Readonly<{
  id: string
  connectorId: string
  direction: "inbound" | "outbound"
  operationKey: string
  idempotencyKey: string
  payloadDigest: string
  status: "pending"
  attempt: 1
  externalReference: null
  lastErrorCode: null
  createdAt: Date
  updatedAt: Date
  completedAt: null
  /** 記録と同じバッチで保存する監査。 */
  auditStatements: ReadonlyArray<IntegrationAuditEffect>
}>

/** 外部交換をpayload digestとidempotency keyで開始する。 */
export class CreateIntegrationExchange {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const exchange = IntegrationExchangeEntity.create(omitKeys(props, ["auditStatements"]))

    if (exchange instanceof Error) {
      return exchange
    }

    if (exchange.status !== "pending" || exchange.attempt !== 1) {
      return new Error("new integration exchange must be pending")
    }

    return this.deps.exchanges.write(exchange, null, props.auditStatements)
  }
}
