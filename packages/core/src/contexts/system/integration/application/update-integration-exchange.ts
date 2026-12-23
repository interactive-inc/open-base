import type { Context } from "@open-base/core/lib/database/execution-context"
import type { OpenAuditedExchanges } from "@open-base/core/system/integration/interface/operations/open-audited-exchanges"
import type { IntegrationExchangeEntity } from "@open-base/core/system/integration/domain/entities/integration-exchange.entity"

type Deps = Readonly<{ exchanges: OpenAuditedExchanges }>

type Props = Readonly<{
  /** 入口が監査に写した時点の交換。保存はこの状態から変わっていないことを照合する。 */
  current: IntegrationExchangeEntity
  status: IntegrationExchangeEntity["status"]
  at: Date
  externalReference: string | null
  errorCode: string | null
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

    return this.deps.exchanges.write(updated, props.current)
  }
}
