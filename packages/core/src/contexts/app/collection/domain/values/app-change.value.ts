import type {
  AppDefinition,
  RecordValues,
} from "@open-base/core/app/collection/lib/collection-fields"

export type AppMigration = {
  expectedSequence: number
  defaults?: Record<string, RecordValues>
  overrides?: { collectionId: string; recordId: string; revision: number; values: RecordValues }[]
  retire?: { collectionId: string; field: string }[]
  confirmAccessChange?: boolean
}
type Target = { version: number; collectionId: string; recordId: string }
type Props = Readonly<{
  appId: string
  commandId: string
  reason: string
  effectiveAt?: number
}> &
  Operation
type Operation =
  | { action: "draft"; expectedVersion: number; definition: AppDefinition }
  | {
      action: "publish"
      version: number
      migration?: AppMigration
      expectedPublishedVersion: number
    }
  | (Target & { action: "create"; values: RecordValues })
  | (Target & { action: "correct"; revision: number; values: RecordValues })
  | (Target & { action: "close" | "void"; revision: number })
export type AppActor = Readonly<{
  organizationId: string
  accountId: string
  channel: string
  grant?: Readonly<{
    id: string
    mode: string
    sponsorId: string
    expiresAt: number
    version: number
  }>
  employeeId: string | null
  principalId: string | null
  credentialId: string | null
  canDesign: boolean
  canPublish: boolean
  canManage: boolean
  canWrite: boolean
}>

export class AppChangeValue {
  readonly appId
  readonly commandId
  readonly reason
  readonly effectiveAt
  readonly operation: Readonly<Operation>

  constructor(props: Props) {
    this.appId = props.appId
    this.commandId = props.commandId
    this.reason = props.reason
    this.effectiveAt = props.effectiveAt

    if (props.action === "draft") {
      this.operation = Object.freeze({
        action: props.action,
        expectedVersion: props.expectedVersion,
        definition: props.definition,
      })
    } else if (props.action === "publish") {
      this.operation = Object.freeze({
        action: props.action,
        version: props.version,
        migration: props.migration,
        expectedPublishedVersion: props.expectedPublishedVersion,
      })
    } else {
      const target = {
        version: props.version,
        collectionId: props.collectionId,
        recordId: props.recordId,
      }

      if (props.action === "create") {
        this.operation = Object.freeze({ ...target, action: props.action, values: props.values })
      } else if (props.action === "correct") {
        this.operation = Object.freeze({
          ...target,
          action: props.action,
          revision: props.revision,
          values: props.values,
        })
      } else {
        this.operation = Object.freeze({
          ...target,
          action: props.action,
          revision: props.revision,
        })
      }
    }

    Object.freeze(this)
  }
}
