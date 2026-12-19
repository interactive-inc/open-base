import {
  type GrantCommand,
  operationPermissions,
} from "@open-base/core/app/collection/domain/definitions/agent-grant.definition"
import type { AppActor } from "@open-base/core/app/collection/domain/definitions/command.definition"

export class AgentGrantEntity {
  private constructor(
    readonly command: GrantCommand,
    readonly actor: AppActor,
    readonly tokenVersion: number,
    readonly now: number,
  ) {
    Object.freeze(this)
  }
  static issue(
    command: GrantCommand,
    actor: AppActor,
    tokenVersion: number,
    permissions: ReadonlySet<string>,
    now: number,
  ) {
    if (actor.credentialId || !actor.employeeId) return null
    if (command.action === "grant") {
      if (command.expiresAt <= now || command.expiresAt - now > 86400000) return null
      if (command.mode === "autonomous" && !actor.canManage) return null
      if (
        command.operations.some((op) =>
          operationPermissions(op).some((key) => !permissions.has(key)),
        )
      )
        return null
      if (
        command.operations.some((op) =>
          op === "draft" || op === "definition"
            ? command.collectionId !== undefined
            : !command.collectionId,
        )
      )
        return null
      if (
        command.mode === "delegated" &&
        command.operations.some((op) => op === "correct" || op === "void")
      )
        return null
    }
    return new AgentGrantEntity(command, actor, tokenVersion, now)
  }
}
