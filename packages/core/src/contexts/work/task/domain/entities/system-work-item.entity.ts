import { z } from "zod"
import { SystemWorkChangeValue } from "@open-base/core/work/task/domain/values/system-work-change.value"
import { SystemWorkActorValue } from "@open-base/core/work/task/domain/values/system-work-actor.value"
import { SystemWorkAuthenticationValue } from "@open-base/core/work/task/domain/values/system-work-authentication.value"
import { SystemWorkHandoverValue } from "@open-base/core/work/task/domain/values/system-work-handover.value"
import { SystemWorkResultValue } from "@open-base/core/work/task/domain/values/system-work-result.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemWorkItemError } from "@open-base/core/work/task/domain/errors"
import { SystemWorkDigestValue } from "@open-base/core/work/task/domain/values/system-work-digest.value"

const systemWorkAuditActions = Object.freeze({
  create: new SystemAuditActionValue({ name: "systemWorkCreate" }).value,
  accept: new SystemAuditActionValue({ name: "systemWorkAccept" }).value,
  submit: new SystemAuditActionValue({ name: "systemWorkSubmit" }).value,
  approve: new SystemAuditActionValue({ name: "systemWorkApprove" }).value,
  return: new SystemAuditActionValue({ name: "systemWorkReturn" }).value,
  request_handover: new SystemAuditActionValue({ name: "systemWorkRequestHandover" }).value,
  accept_handover: new SystemAuditActionValue({ name: "systemWorkAcceptHandover" }).value,
  decline_handover: new SystemAuditActionValue({ name: "systemWorkDeclineHandover" }).value,
  cancel: new SystemAuditActionValue({ name: "systemWorkCancel" }).value,
})

const content = z
  .string()
  .trim()
  .min(1)
  .max(10000)
  .transform((value) => value.replaceAll("\r\n", "\n"))

const instant = z.iso.datetime().transform((value) => new Date(value).toISOString())

const actor = z.custom<SystemWorkActorValue>((value) => value instanceof SystemWorkActorValue)

/** 責任を負えるのは人だけに限る。 */
const human = actor.refine((value) => value.isHuman)

const schema = z.object({
  id: z.uuid().lowercase(),
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  commandId: z.uuid(),
  requestDigest: z.string().regex(/^[0-9a-f]{64}$/),
  action: z.enum([
    "create",
    "accept",
    "submit",
    "approve",
    "return",
    "request_handover",
    "accept_handover",
    "decline_handover",
    "cancel",
  ]),
  title: z.string().trim().min(1).max(300),
  instructions: content,
  acceptanceCriteria: content,
  dueAt: instant.nullable(),
  previousRevisionId: z.uuid().nullable(),
  createdBy: human,
  createdAt: instant,
  assignee: actor,
  accountable: human,
  state: z.enum(["offered", "active", "review_pending", "completed", "cancelled"]),
  result: z
    .custom<SystemWorkResultValue>((value) => value instanceof SystemWorkResultValue)
    .nullable(),
  handover: z
    .custom<SystemWorkHandoverValue>((value) => value instanceof SystemWorkHandoverValue)
    .nullable(),
  actor,
  authentication: z.custom<SystemWorkAuthenticationValue>(
    (value) => value instanceof SystemWorkAuthenticationValue,
  ),
  recovery: z.boolean(),
  reason: z.string().trim().min(1).max(1000),
  recordedAt: instant,
  auditEventId: z.uuid(),
})

type Props = z.output<typeof schema>

type Transition = Readonly<{
  auditEventId: string
  command: unknown
  actor: SystemWorkActorValue
  authentication: SystemWorkAuthenticationValue
  now: Date
  recipient?: SystemWorkActorValue
  recovery?: boolean
}>

function requiresStepUp(kind: SystemWorkChangeValue["action"]["kind"]): boolean {
  return kind !== "create" && kind !== "accept" && kind !== "submit"
}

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

  static restore(input: Props): SystemWorkItemEntity | SystemWorkItemError {
    const parsed = schema.safeParse(input)

    if (!parsed.success) {
      return new SystemWorkItemError("invalid", parsed.error)
    }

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
      !value.authentication.fits(value.actor) ||
      (requiresStepUp(value.action) && !value.authentication.isSteppedUpBy(value.actor)) ||
      (value.recovery && value.action !== "request_handover")
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.result !== null &&
      (!value.result.submittedBy.equals(value.assignee) ||
        Date.parse(value.result.submittedAt) < Date.parse(value.createdAt) ||
        Date.parse(value.result.submittedAt) > Date.parse(value.recordedAt))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.handover !== null &&
      (value.handover.to.equals(value.accountable) ||
        Date.parse(value.handover.requestedAt) < Date.parse(value.createdAt) ||
        Date.parse(value.handover.requestedAt) > Date.parse(value.recordedAt))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.state === "completed" &&
      (!value.actor.equals(value.accountable) ||
        value.result === null ||
        value.actor.overlaps(value.result.submittedBy))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.action === "create" &&
      (value.state !== "offered" ||
        value.result !== null ||
        value.handover !== null ||
        value.createdAt !== value.recordedAt ||
        !value.actor.equals(value.createdBy) ||
        !value.accountable.equals(value.createdBy) ||
        value.previousRevisionId === value.commandId)
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.action === "accept" &&
      (value.state !== "active" ||
        value.result !== null ||
        value.handover !== null ||
        !value.actor.equals(value.assignee))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.action === "submit" &&
      (value.state !== "review_pending" ||
        value.result?.id !== value.commandId ||
        value.result.submittedAt !== value.recordedAt ||
        value.handover !== null ||
        !value.actor.equals(value.assignee))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.action === "return" &&
      (value.state !== "active" ||
        value.result === null ||
        value.handover !== null ||
        !value.actor.equals(value.accountable))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.action === "request_handover" &&
      (value.handover?.id !== value.commandId ||
        value.handover.requestedAt !== value.recordedAt ||
        !value.actor.equals(value.handover.requestedBy) ||
        (!value.recovery && !value.actor.equals(value.accountable)))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.action === "accept_handover" &&
      (value.handover !== null || !value.actor.equals(value.accountable))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      value.action === "decline_handover" &&
      (value.handover !== null || value.actor.equals(value.accountable))
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (value.action === "cancel" && !value.actor.equals(value.accountable)) {
      return new SystemWorkItemError("invalid")
    }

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

    if (
      !command ||
      command.action.kind !== "create" ||
      !Number.isSafeInteger(input.now.getTime()) ||
      input.now.getTime() < 0
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      input.recipient === undefined ||
      input.recipient.accountId !== command.action.assigneeAccountId
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (!input.actor.isHuman) {
      return new SystemWorkItemError("forbidden")
    }

    const requestDigest = await SystemWorkDigestValue.create({
      command: command.toRecord(),
      actor: input.actor.toRecord(),
    })

    if (requestDigest instanceof Error) {
      return requestDigest
    }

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
      createdBy: input.actor,
      createdAt: input.now.toISOString(),
      assignee: input.recipient,
      accountable: input.actor,
      state: "offered",
      result: null,
      handover: null,
      actor: input.actor,
      authentication: input.authentication,
      recovery: false,
      reason: command.reason,
      recordedAt: input.now.toISOString(),
      auditEventId: input.auditEventId,
    })
  }

  async transition(input: Transition): Promise<SystemWorkItemEntity | SystemWorkItemError> {
    const command = SystemWorkChangeValue.parse(input.command)

    if (
      !command ||
      command.action.kind === "create" ||
      !Number.isSafeInteger(input.now.getTime())
    ) {
      return new SystemWorkItemError("invalid")
    }

    if (
      !command.matchesRevision(this) ||
      this.revision === Number.MAX_SAFE_INTEGER ||
      input.now.getTime() < Date.parse(this.recordedAt) ||
      this.state === "completed" ||
      this.state === "cancelled"
    ) {
      return new SystemWorkItemError("conflict")
    }

    if (requiresStepUp(command.action.kind) && !input.authentication.isSteppedUpBy(input.actor)) {
      return new SystemWorkItemError("forbidden")
    }

    if (
      this.handover !== null &&
      command.action.kind !== "accept_handover" &&
      command.action.kind !== "decline_handover" &&
      command.action.kind !== "cancel" &&
      !(command.action.kind === "request_handover" && input.recovery === true)
    ) {
      return new SystemWorkItemError("conflict")
    }

    const requestDigest = await SystemWorkDigestValue.create({
      command: command.toRecord(),
      actor: input.actor.toRecord(),
    })

    if (requestDigest instanceof Error) {
      return requestDigest
    }

    const next: Props = {
      id: this.id,
      revision: this.revision + 1,
      commandId: command.commandId,
      requestDigest: requestDigest.toString(),
      action: command.action.kind,
      title: this.title,
      instructions: this.instructions,
      acceptanceCriteria: this.acceptanceCriteria,
      dueAt: this.dueAt,
      previousRevisionId: this.previousRevisionId,
      createdBy: this.createdBy,
      createdAt: this.createdAt,
      assignee: this.assignee,
      accountable: this.accountable,
      state: this.state,
      result: this.result,
      handover: this.handover,
      actor: input.actor,
      authentication: input.authentication,
      recovery: false,
      reason: command.reason,
      recordedAt: input.now.toISOString(),
      auditEventId: input.auditEventId,
    }

    switch (command.action.kind) {
      case "accept":
        if (!input.actor.equals(this.assignee)) {
          return new SystemWorkItemError("forbidden")
        }

        if (this.state !== "offered") {
          return new SystemWorkItemError("conflict")
        }

        next.state = "active"

        break
      case "submit": {
        if (!input.actor.equals(this.assignee)) {
          return new SystemWorkItemError("forbidden")
        }

        if (this.state !== "active") {
          return new SystemWorkItemError("conflict")
        }

        const result = await SystemWorkResultValue.submit(this, {
          summary: command.action.result.summary,
          evidence: command.action.result.evidence,
          id: command.commandId,
          submittedAt: input.now.toISOString(),
          submittedBy: input.actor,
        })

        if (result instanceof Error) {
          return result
        }

        next.result = result

        next.state = "review_pending"

        break
      }
      case "approve":
      case "return":
        if (!input.actor.equals(this.accountable)) {
          return new SystemWorkItemError("forbidden")
        }

        if (
          this.state !== "review_pending" ||
          this.result === null ||
          !this.result.isReviewedAs(command.action)
        ) {
          return new SystemWorkItemError("conflict")
        }

        if (command.action.kind === "approve" && input.actor.overlaps(this.result.submittedBy)) {
          return new SystemWorkItemError("forbidden")
        }

        next.state = command.action.kind === "approve" ? "completed" : "active"

        break
      case "request_handover": {
        if (!input.actor.equals(this.accountable) && input.recovery !== true) {
          return new SystemWorkItemError("forbidden")
        }

        if (
          input.recipient === undefined ||
          !input.recipient.isHuman ||
          input.recipient.accountId !== command.action.toAccountId ||
          input.recipient.equals(this.accountable)
        ) {
          return new SystemWorkItemError("invalid")
        }

        const handover = SystemWorkHandoverValue.restore({
          id: command.commandId,
          to: input.recipient,
          requestedBy: input.actor,
          requestedAt: input.now.toISOString(),
          reason: command.reason,
        })

        if (handover instanceof Error) {
          return handover
        }

        next.handover = handover

        next.recovery = this.handover !== null || !input.actor.equals(this.accountable)

        break
      }
      case "accept_handover":
      case "decline_handover":
        if (this.handover === null || this.handover.id !== command.action.handoverId) {
          return new SystemWorkItemError("conflict")
        }

        if (!input.actor.equals(this.handover.to)) {
          return new SystemWorkItemError("forbidden")
        }

        if (command.action.kind === "accept_handover") {
          next.accountable = this.handover.to
        }

        next.handover = null

        break
      case "cancel":
        if (!input.actor.equals(this.accountable)) {
          return new SystemWorkItemError("forbidden")
        }

        next.state = "cancelled"
        next.handover = null

        break
    }

    return SystemWorkItemEntity.restore(next)
  }

  async matches(command: unknown, actor: SystemWorkActorValue): Promise<boolean> {
    const change = SystemWorkChangeValue.parse(command)

    if (!change) {
      return false
    }

    const digest = await SystemWorkDigestValue.create({
      command: change.toRecord(),
      actor: actor.toRecord(),
    })

    return digest instanceof SystemWorkDigestValue && digest.toString() === this.requestDigest
  }

  async verifyResult(): Promise<boolean> {
    return this.result === null || this.result.isFor(this)
  }

  /** 消せる作業か。成果を承認した作業は、承認の記録を残すため消さない。 */
  get isDeletable(): boolean {
    return this.state !== "completed"
  }

  audit(before: SystemWorkItemEntity | null): SystemAuditEventValue | Error {
    return SystemAuditEventValue.restore({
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
