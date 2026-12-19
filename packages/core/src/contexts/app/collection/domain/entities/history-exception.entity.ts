import type { AppActor } from "@open-base/core/app/collection/domain/definitions/command.definition"
import type { HistoryExceptionCommand } from "@open-base/core/app/collection/domain/definitions/history-exception.definition"

export class HistoryExceptionEntity {
  private constructor(
    readonly command: HistoryExceptionCommand,
    readonly actor: AppActor,
    readonly now: number,
  ) {
    Object.freeze(command)
    Object.freeze(this)
  }
  static authorize(command: HistoryExceptionCommand, actor: AppActor, now: number) {
    if (actor.credentialId || !actor.employeeId) return null
    if (command.action === "read" ? actor.canManage : !actor.canManage) return null
    if (
      command.action === "issue" &&
      (command.recipient === actor.accountId ||
        command.expiresAt <= now ||
        command.expiresAt > now + 900000)
    )
      return null
    return new HistoryExceptionEntity(command, actor, now)
  }
  get metadata() {
    return { ...this.command, rule: "history.manager.v1", scope: "one_read" }
  }
}
