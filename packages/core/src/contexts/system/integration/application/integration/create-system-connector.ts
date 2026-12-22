import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemConnectorEntity } from "@open-base/core/system/integration/domain/entities/system-connector.entity"

type SystemConnectorWriteResult =
  | Readonly<{
      kind: "created"
      connector: SystemConnectorEntity
    }>
  | Readonly<{
      kind: "replayed"
      connector: SystemConnectorEntity
    }>
  | Readonly<{
      kind: "conflict"
    }>
  | Readonly<{
      kind: "unavailable"
      cause: unknown
    }>

type Deps = Readonly<{
  write: (connector: SystemConnectorEntity) => Promise<SystemConnectorWriteResult>
}>

type Props = Readonly<{
  id: string
  key: string
  name: string
  direction: "inbound" | "outbound" | "bidirectional"
  transport: "api" | "file" | "webhook"
  status: "active"
  revision: 1
  createdAt: Date
  updatedAt: Date
}>

/** 検証済みConnector定義をidempotentに作成する。 */
export class CreateSystemConnector {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemConnectorWriteResult | Error> {
    const connector = SystemConnectorEntity.create(props)

    if (connector instanceof Error) {
      return connector
    }

    return this.deps.write(connector)
  }
}
