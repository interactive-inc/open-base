import type { Context } from "@open-base/core/lib/database/execution-context"
import type { IntegrationExchangeEntity } from "@open-base/core/system/integration/domain/entities/integration-exchange.entity"

type SystemIntegrationExchangeWriteResult =
  | Readonly<{
      kind: "written"
      exchange: IntegrationExchangeEntity
      replayed: boolean
    }>
  | Readonly<{
      kind: "conflict"
    }>
  | Readonly<{
      kind: "unavailable"
      cause: unknown
    }>

type Deps = Readonly<{
  find: (id: string) => Promise<IntegrationExchangeEntity | null | Error>
  write: (
    exchange: IntegrationExchangeEntity,
    expectedExchange: IntegrationExchangeEntity | null,
  ) => Promise<SystemIntegrationExchangeWriteResult>
}>

type Props = Readonly<{
  id: string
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

  async execute(props: Props): Promise<SystemIntegrationExchangeWriteResult | Error | null> {
    const current = await this.deps.find(props.id)

    if (current === null || current instanceof Error) {
      return current
    }

    const updated = current.transition(props.status, props.at, {
      externalReference: props.externalReference,
      errorCode: props.errorCode,
    })

    if (updated instanceof Error) {
      return updated
    }

    return this.deps.write(updated, current)
  }
}
