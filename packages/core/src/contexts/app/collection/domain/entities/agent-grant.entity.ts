import { grantFields, type GrantCommand } from "@open-base/core/app/collection/lib/grant-fields"
import type { AppActor } from "@open-base/core/app/collection/domain/values/app-change.value"

type Props = Readonly<{
  actor: AppActor
  tokenVersion: number
  now: number
  action: "grant" | "revoke"
  grantId: string
  appId: string
  reason: string
  principalId: string | null
  credentialId: string | null
  channel: "api" | "mcp" | null
  expiresAt: number | null
  version: number | null
  collectionId: string | null
  mode: "autonomous" | "delegated" | null
  operations: ReadonlyArray<
    "search" | "create" | "close" | "correct" | "void" | "draft" | "definition"
  > | null
}>

export class AgentGrantEntity {
  readonly action
  readonly grantId
  readonly appId
  readonly reason
  readonly principalId
  readonly credentialId
  readonly channel
  readonly expiresAt
  readonly version
  readonly collectionId
  readonly mode
  readonly operations

  readonly actor
  readonly tokenVersion
  readonly now

  private constructor(props: Props) {
    this.actor = props.actor
    this.tokenVersion = props.tokenVersion
    this.now = props.now
    this.action = props.action
    this.grantId = props.grantId
    this.appId = props.appId
    this.reason = props.reason
    this.principalId = props.principalId
    this.credentialId = props.credentialId
    this.channel = props.channel
    this.expiresAt = props.expiresAt
    this.version = props.version
    this.collectionId = props.collectionId
    this.mode = props.mode
    this.operations = props.operations
    Object.freeze(this)
  }
  static issue(
    command: GrantCommand,
    actor: AppActor,
    tokenVersion: number,
    permissions: ReadonlySet<string>,
    now: number,
  ) {
    if (actor.credentialId || !actor.employeeId) {
      return null
    }

    if (command.action === "grant") {
      if (command.expiresAt <= now || command.expiresAt - now > 86400000) {
        return null
      }

      if (command.mode === "autonomous" && !actor.canManage) {
        return null
      }

      if (
        command.operations.some((op) =>
          grantFields.requiredPermissions(op).some((key) => !permissions.has(key)),
        )
      ) {
        return null
      }

      if (
        command.operations.some((op) =>
          op === "draft" || op === "definition"
            ? command.collectionId !== undefined
            : !command.collectionId,
        )
      ) {
        return null
      }

      if (
        command.mode === "delegated" &&
        command.operations.some((op) => op === "correct" || op === "void")
      ) {
        return null
      }
    }

    return new AgentGrantEntity({
      actor,
      tokenVersion,
      now,
      action: command.action,
      grantId: command.grantId,
      appId: command.appId,
      reason: command.reason,
      principalId: command.action === "grant" ? command.principalId : null,
      credentialId: command.action === "grant" ? command.credentialId : null,
      channel: command.action === "grant" ? command.channel : null,
      expiresAt: command.action === "grant" ? command.expiresAt : null,
      version: command.action === "grant" ? command.version : null,
      collectionId: command.action === "grant" ? (command.collectionId ?? null) : null,
      mode: command.action === "grant" ? command.mode : null,
      operations: command.action === "grant" ? Object.freeze([...command.operations]) : null,
    })
  }
}
