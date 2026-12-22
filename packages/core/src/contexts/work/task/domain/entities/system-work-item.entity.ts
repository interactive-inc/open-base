import { systemWorkItemRules } from "@open-base/core/work/task/lib/work/system-work-item-rules"
import {
  SystemWorkChangeValue,
  type SystemWorkChange,
} from "@open-base/core/work/task/domain/values/work/system-work-change.value"
import {
  type SystemWorkResult,
  type SystemWorkHandover,
} from "@open-base/core/work/task/lib/work/system-work-result-rules"
import {
  systemWorkActorRules,
  type SystemWorkActor,
  type SystemWorkAuthentication,
  type SystemWorkHuman,
} from "@open-base/core/work/task/lib/work/system-work-actor-rules"
import { restoreAuditEvent } from "@open-base/core/system/audit/lib/events/restore-audit-event"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkDigestValue } from "@open-base/core/work/task/domain/values/work/system-work-digest.value"

const systemWorkAuditActions = Object.freeze({
  create: SYSTEM_AUDIT_ACTIONS.systemWorkCreate,
  accept: SYSTEM_AUDIT_ACTIONS.systemWorkAccept,
  submit: SYSTEM_AUDIT_ACTIONS.systemWorkSubmit,
  approve: SYSTEM_AUDIT_ACTIONS.systemWorkApprove,
  return: SYSTEM_AUDIT_ACTIONS.systemWorkReturn,
  request_handover: SYSTEM_AUDIT_ACTIONS.systemWorkRequestHandover,
  accept_handover: SYSTEM_AUDIT_ACTIONS.systemWorkAcceptHandover,
  decline_handover: SYSTEM_AUDIT_ACTIONS.systemWorkDeclineHandover,
  cancel: SYSTEM_AUDIT_ACTIONS.systemWorkCancel,
})

type Transition = Readonly<{
  auditEventId: string
  command: unknown
  actor: SystemWorkActor
  authentication: SystemWorkAuthentication
  now: Date
  recipient?: SystemWorkActor
  recovery?: boolean
}>

function sameActor(left: SystemWorkActor, right: SystemWorkActor): boolean {
  return (
    left.accountId === right.accountId &&
    left.principalId === right.principalId &&
    left.kind === right.kind
  )
}

function requiresStepUp(kind: SystemWorkChange["kind"]): boolean {
  return kind !== "create" && kind !== "accept" && kind !== "submit"
}

type Props = Readonly<{
  id: string
  revision: number
  commandId: string
  requestDigest: string
  action: keyof typeof systemWorkAuditActions
  title: string
  instructions: string
  acceptanceCriteria: string
  dueAt: string | null
  previousRevisionId: string | null
  createdBy: SystemWorkHuman
  createdAt: string
  assignee: SystemWorkActor
  accountable: SystemWorkHuman
  state: "active" | "offered" | "review_pending" | "completed" | "cancelled"
  result: SystemWorkResult | null
  handover: SystemWorkHandover | null
  actor: SystemWorkActor
  authentication: SystemWorkAuthentication
  recovery: boolean
  reason: string
  recordedAt: string
  auditEventId: string
}>

/** 依頼・成果・確認・責任者の引継ぎを、変更不能な版として保持する。 */
export class SystemWorkItemEntity {
  readonly id
  readonly revision
  readonly commandId
  readonly requestDigest
  readonly action
  readonly title
  readonly instructions
  readonly acceptanceCriteria
  readonly dueAt
  readonly previousRevisionId
  readonly createdBy
  readonly createdAt
  readonly assignee
  readonly accountable
  readonly state
  readonly result
  readonly handover
  readonly actor
  readonly authentication
  readonly recovery
  readonly reason
  readonly recordedAt
  readonly auditEventId

  private constructor(props: Props) {
    this.id = props.id
    this.revision = props.revision
    this.commandId = props.commandId
    this.requestDigest = props.requestDigest
    this.action = props.action
    this.title = props.title
    this.instructions = props.instructions
    this.acceptanceCriteria = props.acceptanceCriteria
    this.dueAt = props.dueAt
    this.previousRevisionId = props.previousRevisionId
    this.createdBy = props.createdBy
    this.createdAt = props.createdAt
    this.assignee = props.assignee
    this.accountable = props.accountable
    this.state = props.state
    this.result = props.result
    this.handover = props.handover
    this.actor = props.actor
    this.authentication = props.authentication
    this.recovery = props.recovery
    this.reason = props.reason
    this.recordedAt = props.recordedAt
    this.auditEventId = props.auditEventId
    Object.freeze(this)
  }

  static restore(input: unknown): SystemWorkItemEntity | SystemWorkItemError {
    const parsed = systemWorkItemRules.schema.safeParse(input)
    if (!parsed.success) return new SystemWorkItemError("invalid", parsed.error)
    const value = parsed.data
    if (
      Date.parse(value.createdAt) < 0 ||
      Date.parse(value.recordedAt) < Date.parse(value.createdAt) ||
      (value.dueAt !== null && Date.parse(value.dueAt) < Date.parse(value.createdAt)) ||
      (value.revision === 1) !== (value.action === "create") ||
      (value.state === "offered" && value.result !== null) ||
      ((value.state === "review_pending" || value.state === "completed") &&
        value.result === null) ||
      (value.state === "completed" && value.action !== "approve") ||
      (value.state === "cancelled" && value.action !== "cancel") ||
      ((value.state === "completed" || value.state === "cancelled") && value.handover !== null) ||
      (value.actor.kind === "human" && value.authentication.credentialId !== null) ||
      (value.actor.kind === "agent" &&
        (value.authentication.credentialId === null ||
          value.authentication.stepUpGrantId !== null)) ||
      (requiresStepUp(value.action) &&
        (value.actor.kind !== "human" || value.authentication.stepUpGrantId === null)) ||
      (value.recovery && value.action !== "request_handover")
    )
      return new SystemWorkItemError("invalid")
    if (
      value.result !== null &&
      (!sameActor(value.result.submittedBy, value.assignee) ||
        Date.parse(value.result.submittedAt) < Date.parse(value.createdAt) ||
        Date.parse(value.result.submittedAt) > Date.parse(value.recordedAt))
    )
      return new SystemWorkItemError("invalid")
    if (
      value.handover !== null &&
      (sameActor(value.handover.to, value.accountable) ||
        Date.parse(value.handover.requestedAt) < Date.parse(value.createdAt) ||
        Date.parse(value.handover.requestedAt) > Date.parse(value.recordedAt))
    )
      return new SystemWorkItemError("invalid")
    if (
      value.state === "completed" &&
      (!sameActor(value.actor, value.accountable) ||
        value.actor.principalId === value.result?.submittedBy.principalId ||
        value.actor.accountId === value.result?.submittedBy.accountId)
    )
      return new SystemWorkItemError("invalid")
    if (
      value.action === "create" &&
      (value.state !== "offered" ||
        value.result !== null ||
        value.handover !== null ||
        value.createdAt !== value.recordedAt ||
        !sameActor(value.actor, value.createdBy) ||
        !sameActor(value.accountable, value.createdBy) ||
        value.previousRevisionId === value.commandId)
    )
      return new SystemWorkItemError("invalid")
    if (
      value.action === "accept" &&
      (value.state !== "active" ||
        value.result !== null ||
        value.handover !== null ||
        !sameActor(value.actor, value.assignee))
    )
      return new SystemWorkItemError("invalid")
    if (
      value.action === "submit" &&
      (value.state !== "review_pending" ||
        value.result?.id !== value.commandId ||
        value.result.submittedAt !== value.recordedAt ||
        value.handover !== null ||
        !sameActor(value.actor, value.assignee))
    )
      return new SystemWorkItemError("invalid")
    if (
      value.action === "return" &&
      (value.state !== "active" ||
        value.result === null ||
        value.handover !== null ||
        !sameActor(value.actor, value.accountable))
    )
      return new SystemWorkItemError("invalid")
    if (
      value.action === "request_handover" &&
      (value.handover?.id !== value.commandId ||
        value.handover.requestedAt !== value.recordedAt ||
        !sameActor(value.actor, value.handover.requestedBy) ||
        (!value.recovery && !sameActor(value.actor, value.accountable)))
    )
      return new SystemWorkItemError("invalid")
    if (
      value.action === "accept_handover" &&
      (value.handover !== null || !sameActor(value.actor, value.accountable))
    )
      return new SystemWorkItemError("invalid")
    if (
      value.action === "decline_handover" &&
      (value.handover !== null || sameActor(value.actor, value.accountable))
    )
      return new SystemWorkItemError("invalid")
    if (value.action === "cancel" && !sameActor(value.actor, value.accountable))
      return new SystemWorkItemError("invalid")
    return new SystemWorkItemEntity({
      id: value.id,
      revision: value.revision,
      commandId: value.commandId,
      requestDigest: value.requestDigest,
      action: value.action,
      title: value.title,
      instructions: value.instructions,
      acceptanceCriteria: value.acceptanceCriteria,
      dueAt: value.dueAt,
      previousRevisionId: value.previousRevisionId,
      createdBy: value.createdBy,
      createdAt: value.createdAt,
      assignee: value.assignee,
      accountable: value.accountable,
      state: value.state,
      result: value.result,
      handover: value.handover,
      actor: value.actor,
      authentication: value.authentication,
      recovery: value.recovery,
      reason: value.reason,
      recordedAt: value.recordedAt,
      auditEventId: value.auditEventId,
    })
  }

  static async create(input: Transition): Promise<SystemWorkItemEntity | SystemWorkItemError> {
    const command = SystemWorkChangeValue.parse(input.command)
    const actor = systemWorkActorRules.schema.safeParse(input.actor)
    const authentication = systemWorkActorRules.systemWorkAuthenticationSchema.safeParse(
      input.authentication,
    )
    if (
      !command ||
      command.action.kind !== "create" ||
      !actor.success ||
      !authentication.success ||
      !Number.isSafeInteger(input.now.getTime()) ||
      input.now.getTime() < 0
    )
      return new SystemWorkItemError("invalid")
    const assignee = systemWorkActorRules.schema.safeParse(input.recipient)
    if (!assignee.success || assignee.data.accountId !== command.action.assigneeAccountId)
      return new SystemWorkItemError("invalid")
    if (actor.data.kind !== "human") return new SystemWorkItemError("forbidden")
    const requestDigest = await SystemWorkDigestValue.create({
      command: command.toRecord(),
      actor: actor.data,
    })
    if (requestDigest instanceof Error) return requestDigest
    return SystemWorkItemEntity.restore({
      id: command.id,
      revision: 1,
      commandId: command.commandId,
      requestDigest: requestDigest.toString(),
      action: "create",
      title: command.action.title,
      instructions: command.action.instructions,
      acceptanceCriteria: command.action.acceptanceCriteria,
      dueAt: command.action.dueAt,
      previousRevisionId: command.action.previousRevisionId,
      createdBy: actor.data,
      createdAt: input.now.toISOString(),
      assignee: assignee.data,
      accountable: actor.data,
      state: "offered",
      result: null,
      handover: null,
      actor: actor.data,
      authentication: authentication.data,
      recovery: false,
      reason: command.reason,
      recordedAt: input.now.toISOString(),
      auditEventId: input.auditEventId,
    })
  }

  async transition(input: Transition): Promise<SystemWorkItemEntity | SystemWorkItemError> {
    const command = SystemWorkChangeValue.parse(input.command)
    const actor = systemWorkActorRules.schema.safeParse(input.actor)
    const authentication = systemWorkActorRules.systemWorkAuthenticationSchema.safeParse(
      input.authentication,
    )
    if (
      !command ||
      command.action.kind === "create" ||
      !actor.success ||
      !authentication.success ||
      !Number.isSafeInteger(input.now.getTime())
    )
      return new SystemWorkItemError("invalid")
    const previous = systemWorkItemRules.schema.parse(this)
    if (
      !command.matchesRevision(previous) ||
      previous.revision === Number.MAX_SAFE_INTEGER ||
      input.now.getTime() < Date.parse(previous.recordedAt) ||
      previous.state === "completed" ||
      previous.state === "cancelled"
    )
      return new SystemWorkItemError("conflict")
    if (
      requiresStepUp(command.action.kind) &&
      (actor.data.kind !== "human" || authentication.data.stepUpGrantId === null)
    )
      return new SystemWorkItemError("forbidden")
    if (
      previous.handover !== null &&
      command.action.kind !== "accept_handover" &&
      command.action.kind !== "decline_handover" &&
      command.action.kind !== "cancel" &&
      !(command.action.kind === "request_handover" && input.recovery === true)
    )
      return new SystemWorkItemError("conflict")
    const requestDigest = await SystemWorkDigestValue.create({
      command: command.toRecord(),
      actor: actor.data,
    })
    if (requestDigest instanceof Error) return requestDigest
    const next = {
      ...previous,
      revision: previous.revision + 1,
      commandId: command.commandId,
      action: command.action.kind,
      requestDigest: requestDigest.toString(),
      actor: actor.data,
      authentication: authentication.data,
      recovery: false,
      reason: command.reason,
      recordedAt: input.now.toISOString(),
      auditEventId: input.auditEventId,
    }
    switch (command.action.kind) {
      case "accept":
        if (!sameActor(actor.data, previous.assignee)) return new SystemWorkItemError("forbidden")
        if (previous.state !== "offered") return new SystemWorkItemError("conflict")
        next.state = "active"
        break
      case "submit": {
        if (!sameActor(actor.data, previous.assignee)) return new SystemWorkItemError("forbidden")
        if (previous.state !== "active") return new SystemWorkItemError("conflict")
        const digest = await SystemWorkDigestValue.create({
          workItemId: previous.id,
          acceptanceCriteria: previous.acceptanceCriteria,
          instructions: previous.instructions,
          resultId: command.commandId,
          ...command.action.result,
        })
        if (digest instanceof Error) return digest
        next.result = {
          id: command.commandId,
          ...command.action.result,
          digest: digest.toString(),
          submittedAt: input.now.toISOString(),
          submittedBy: actor.data,
        }
        next.state = "review_pending"
        break
      }
      case "approve":
      case "return":
        if (!sameActor(actor.data, previous.accountable))
          return new SystemWorkItemError("forbidden")
        if (
          previous.state !== "review_pending" ||
          previous.result?.id !== command.action.resultId ||
          previous.result.digest !== command.action.resultDigest
        )
          return new SystemWorkItemError("conflict")
        if (
          command.action.kind === "approve" &&
          (actor.data.accountId === previous.result.submittedBy.accountId ||
            actor.data.principalId === previous.result.submittedBy.principalId)
        )
          return new SystemWorkItemError("forbidden")
        next.state = command.action.kind === "approve" ? "completed" : "active"
        break
      case "request_handover": {
        if (!sameActor(actor.data, previous.accountable) && input.recovery !== true)
          return new SystemWorkItemError("forbidden")
        const recipient = systemWorkActorRules.schema.safeParse(input.recipient)
        if (
          !recipient.success ||
          recipient.data.kind !== "human" ||
          recipient.data.accountId !== command.action.toAccountId ||
          sameActor(recipient.data, previous.accountable)
        )
          return new SystemWorkItemError("invalid")
        next.handover = {
          id: command.commandId,
          to: { ...recipient.data, kind: "human" },
          requestedBy: { ...actor.data, kind: "human" },
          requestedAt: input.now.toISOString(),
          reason: command.reason,
        }
        next.recovery = previous.handover !== null || !sameActor(actor.data, previous.accountable)
        break
      }
      case "accept_handover":
      case "decline_handover":
        if (previous.handover === null || previous.handover.id !== command.action.handoverId)
          return new SystemWorkItemError("conflict")
        if (!sameActor(actor.data, previous.handover.to))
          return new SystemWorkItemError("forbidden")
        if (command.action.kind === "accept_handover") next.accountable = previous.handover.to
        next.handover = null
        break
      case "cancel":
        if (!sameActor(actor.data, previous.accountable))
          return new SystemWorkItemError("forbidden")
        next.state = "cancelled"
        next.handover = null
        break
    }
    return SystemWorkItemEntity.restore(next)
  }

  async matches(command: unknown, actor: SystemWorkActor): Promise<boolean> {
    const parsed = SystemWorkChangeValue.schema.safeParse(command)
    if (!parsed.success) return false
    const digest = await SystemWorkDigestValue.create({ command: parsed.data, actor })
    return digest instanceof SystemWorkDigestValue && digest.toString() === this.requestDigest
  }

  async verifyResult(): Promise<boolean> {
    if (this.result === null) return true
    const digest = await SystemWorkDigestValue.create({
      workItemId: this.id,
      acceptanceCriteria: this.acceptanceCriteria,
      instructions: this.instructions,
      resultId: this.result.id,
      summary: this.result.summary,
      evidence: this.result.evidence,
    })
    return digest instanceof SystemWorkDigestValue && digest.toString() === this.result.digest
  }

  /**
   * 消せる作業か。成果を承認した作業は、承認の記録を残すため消さない。消せるのは今の責任者だけで、人が直前の再認証を
   * 受けて行う。
   */
  canBeDeletedBy(actor: SystemWorkActor, authentication: SystemWorkAuthentication) {
    if (this.state === "completed") return new SystemWorkItemError("approved")
    if (
      actor.kind !== "human" ||
      authentication.stepUpGrantId === null ||
      !sameActor(actor, this.accountable)
    )
      return new SystemWorkItemError("forbidden")
    return true
  }

  /** 消したことの監査。消す前の最新の版を残し、消した後の版は無い。 */
  deletionAudit(
    actor: SystemWorkActor,
    authentication: SystemWorkAuthentication,
    now: Date,
    auditEventId: string,
  ): SystemAuditEventProps | Error {
    return restoreAuditEvent({
      eventId: auditEventId,
      actorAccountId: actor.accountId,
      action: SYSTEM_AUDIT_ACTIONS.systemWorkDelete,
      targetType: "system:work-item",
      targetId: this.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        principal_id: actor.principalId,
        principal_kind: actor.kind,
        token_version: authentication.tokenVersion,
        credential_id: authentication.credentialId,
        step_up_grant_id: authentication.stepUpGrantId,
        recovery: false,
      }),
      beforeJson: JSON.stringify({ id: this.id, revision: this.revision }),
      afterJson: null,
      metadataJson: null,
      occurredAtEpochMilliseconds: now.getTime(),
    })
  }

  audit(before: SystemWorkItemEntity | null): SystemAuditEventProps | Error {
    return restoreAuditEvent({
      eventId: this.auditEventId,
      actorAccountId: this.actor.accountId,
      action: systemWorkAuditActions[this.action],
      targetType: "system:work-item",
      targetId: this.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        principal_id: this.actor.principalId,
        principal_kind: this.actor.kind,
        token_version: this.authentication.tokenVersion,
        credential_id: this.authentication.credentialId,
        step_up_grant_id: this.authentication.stepUpGrantId,
        recovery: this.recovery,
      }),
      beforeJson: before === null ? null : JSON.stringify(before),
      afterJson: JSON.stringify(this),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(this.recordedAt),
    })
  }
}
