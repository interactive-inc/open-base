import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"
import type { AppDefinitionValue } from "@open-base/core/collection/collection/domain/values/app-definition.value"
import type { AppMigrationValue } from "@open-base/core/collection/collection/domain/values/app-migration.value"
import type { RecordEntity } from "@open-base/core/collection/collection/domain/entities/record.entity"

type Props = Readonly<{
  actor: AppActor
  sequence: number
  definition: AppDefinitionValue
  record: RecordEntity | null
  now: number
  action: "draft" | "publish" | "create" | "correct" | "close" | "void"
  appId: string
  commandId: string
  reason: string
  effectiveAt: number | undefined
  version: number
  expectedPublishedVersion: number | null
  migration: AppMigrationValue | null
}>

/** アプリの今の状態に操作を当てはめて決めた、一つの変更。履歴の一行になる。 */
export class AppChangeEntity {
  readonly action
  readonly appId
  readonly commandId
  readonly reason
  readonly effectiveAt
  readonly version
  readonly expectedPublishedVersion
  readonly migration

  readonly actor
  readonly sequence
  readonly definition
  readonly record
  readonly now

  constructor(props: Props) {
    this.actor = props.actor
    this.sequence = props.sequence
    this.definition = props.definition
    this.record = props.record
    this.now = props.now
    this.action = props.action
    this.appId = props.appId
    this.commandId = props.commandId
    this.reason = props.reason
    this.effectiveAt = props.effectiveAt
    this.version = props.version
    this.expectedPublishedVersion = props.expectedPublishedVersion
    this.migration = props.migration
    Object.freeze(this)
  }
}
