import type { Context } from "@open-base/core/lib/database/execution-context"
import { IntegrationExchangeEntity } from "@open-base/core/system/integration/domain/entities/integration-exchange.entity"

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
  write: (
    exchange: IntegrationExchangeEntity,
    expectedExchange: IntegrationExchangeEntity | null,
  ) => Promise<SystemIntegrationExchangeWriteResult>
}>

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
}>

/** 外部交換をpayload digestとidempotency keyで開始する。 */
export class CreateIntegrationExchange {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemIntegrationExchangeWriteResult | Error> {
    const exchange = IntegrationExchangeEntity.create(props)

    if (exchange instanceof Error) {
      return exchange
    }

    if (exchange.status !== "pending" || exchange.attempt !== 1) {
      return new Error("new integration exchange must be pending")
    }

    return this.deps.write(exchange, null)
  }
}
