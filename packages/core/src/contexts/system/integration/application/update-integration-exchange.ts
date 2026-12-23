import type { Context } from "@open-base/core/lib/database/execution-context"
import type { SystemIntegrationExchangeRepository } from "@open-base/core/system/integration/infrastructure/repositories/system-integration-exchange.repository"
import type { IntegrationAuditEffect } from "@open-base/core/system/integration/lib/integration-audit-effect"
import type { IntegrationExchangeEntity } from "@open-base/core/system/integration/domain/entities/integration-exchange.entity"

type Deps = Readonly<{ exchanges: SystemIntegrationExchangeRepository }>

type Props = Readonly<{
  /** 入口が監査に写した時点の交換。保存はこの状態から変わっていないことを照合する。 */
  current: IntegrationExchangeEntity
  status: IntegrationExchangeEntity["status"]
  at: Date
  externalReference: string | null
  errorCode: string | null
  /** 記録と同じバッチで保存する監査。 */
  auditStatements: ReadonlyArray<IntegrationAuditEffect>
}>

/** 外部交換を成功・失敗・取消・retryへ楽観的に更新する。 */
export class UpdateIntegrationExchange {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const updated = props.current.transition(props.status, props.at, {
      externalReference: props.externalReference,
      errorCode: props.errorCode,
    })

    if (updated instanceof Error) {
      return updated
    }

    return this.deps.exchanges.write(updated, props.current, props.auditStatements)
  }
}
