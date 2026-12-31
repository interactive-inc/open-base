import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import type { SystemConnectorRepository } from "@open-base/core/system/integration/infrastructure/repositories/system-connector.repository"
import { SystemConnectorEntity } from "@open-base/core/system/integration/domain/entities/system-connector.entity"

type Deps = Readonly<{ connectors: SystemConnectorRepository }>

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
  /** 入口が作った監査の書き込み。記録と同じバッチで保存し、ここでは中身を読まない。 */
  guard?: Parameters<SystemConnectorRepository["write"]>[2]
  auditStatements: NonNullable<Parameters<SystemConnectorRepository["write"]>[1]>
}>

/** 検証済みConnector定義をidempotentに作成する。 */
export class CreateSystemConnector {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const connector = SystemConnectorEntity.create(omitKeys(props, ["auditStatements", "guard"]))

    if (connector instanceof Error) {
      return connector
    }

    return this.deps.connectors.write(connector, props.auditStatements, props.guard)
  }
}
