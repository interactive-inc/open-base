import type { AppActor } from "@open-base/core/collection/collection/domain/values/app-actor.value"

type Props = Readonly<{
  actor: AppActor
  now: number
  action: "read" | "issue" | "review" | "revoke"
  exceptionId: string
  appId: string
  reason: string
  recipient: string | null
  expiresAt: number | null
  incident: string | null
  recordId: string | null
  collectionId: string | null
  recordSequence: number | null
}>

type Command =
  | Readonly<{
      action: "issue"
      appId: string
      exceptionId: string
      reason: string
      recipient: string
      incident: string
      collectionId: string
      recordId: string
      recordSequence: number
      expiresAt: number
    }>
  | Readonly<{
      action: "read" | "revoke" | "review"
      appId: string
      exceptionId: string
      reason: string
    }>

/** 管理者以外の一人に、一件の記録の履歴を一度だけ読ませる例外の操作。 */
export class HistoryExceptionEntity {
  readonly action
  readonly exceptionId
  readonly appId
  readonly reason
  readonly recipient
  readonly expiresAt
  readonly incident
  readonly recordId
  readonly collectionId
  readonly recordSequence

  readonly actor
  readonly now

  private constructor(props: Props) {
    this.actor = props.actor
    this.now = props.now
    this.action = props.action
    this.exceptionId = props.exceptionId
    this.appId = props.appId
    this.reason = props.reason
    this.recipient = props.recipient
    this.expiresAt = props.expiresAt
    this.incident = props.incident
    this.recordId = props.recordId
    this.collectionId = props.collectionId
    this.recordSequence = props.recordSequence
    Object.freeze(this)
  }
  /** 発行と取消、事後確認とその一覧は管理担当の社員に限る。 */
  static canManage(actor: AppActor) {
    return actor.canManage && !!actor.employeeId && !actor.credentialId
  }
  static authorize(command: Command, actor: AppActor, now: number) {
    if (
      command.action === "read"
        ? actor.credentialId || !actor.employeeId || actor.canManage
        : !HistoryExceptionEntity.canManage(actor)
    ) {
      return null
    }

    if (
      command.action === "issue" &&
      (command.recipient === actor.accountId ||
        command.expiresAt <= now ||
        command.expiresAt > now + 900000)
    ) {
      return null
    }

    return new HistoryExceptionEntity({
      actor,
      now,
      action: command.action,
      exceptionId: command.exceptionId,
      appId: command.appId,
      reason: command.reason,
      recipient: command.action === "issue" ? command.recipient : null,
      expiresAt: command.action === "issue" ? command.expiresAt : null,
      incident: command.action === "issue" ? command.incident : null,
      recordId: command.action === "issue" ? command.recordId : null,
      collectionId: command.action === "issue" ? command.collectionId : null,
      recordSequence: command.action === "issue" ? command.recordSequence : null,
    })
  }
  get metadata() {
    const details = {
      appId: this.appId,
      exceptionId: this.exceptionId,
      reason: this.reason,
      action: this.action,
      rule: "history.manager.v1",
      scope: "one_read",
    }

    return this.action === "issue"
      ? {
          ...details,
          recipient: this.recipient,
          incident: this.incident,
          collectionId: this.collectionId,
          recordId: this.recordId,
          recordSequence: this.recordSequence,
          expiresAt: this.expiresAt,
        }
      : details
  }
}
