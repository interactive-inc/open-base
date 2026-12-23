import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { z } from "zod"

const commandSchema = z.strictObject({
  id: z.uuid().lowercase(),
  attachmentId: z.string().min(1).max(64),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  kind: z.enum(["hold", "retention"]),
  retainUntil: z.iso
    .datetime()
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  reason: z.string().trim().min(1).max(1000),
  actorAccountId: z.string().min(1).max(255),
})

const releaseSchema = z.strictObject({
  operationId: z.uuid(),
  reason: z.string().trim().min(1).max(1000),
  actorAccountId: z.string().min(1).max(255),
  at: z.iso.datetime(),
  auditEventId: z.uuid(),
})

const preservationSchema = commandSchema.extend({
  createdAt: z.iso.datetime(),
  auditEventId: z.uuid(),
  revision: z.union([z.literal(1), z.literal(2)]),
  release: releaseSchema.nullable(),
})

const releaseCommandSchema = z.strictObject({
  id: z.uuid().lowercase(),
  attachmentId: z.string().min(1).max(64),
  operationId: z.uuid(),
  expectedRevision: z.literal(1),
  reason: z.string().trim().min(1).max(1000),
  actorAccountId: z.string().min(1).max(255),
})

type Props = z.output<typeof preservationSchema>

/** 内容を固定した添付の保全と、削除停止の一度だけの解除を記録する。 */
export class AttachmentPreservationEntity {
  readonly id
  readonly attachmentId
  readonly sha256
  readonly kind
  readonly retainUntil
  readonly reason
  readonly actorAccountId
  readonly createdAt
  readonly auditEventId
  readonly revision
  readonly release

  private constructor(props: Props) {
    this.id = props.id
    this.attachmentId = props.attachmentId
    this.sha256 = props.sha256
    this.kind = props.kind
    this.retainUntil = props.retainUntil
    this.reason = props.reason
    this.actorAccountId = props.actorAccountId
    this.createdAt = props.createdAt
    this.auditEventId = props.auditEventId
    this.revision = props.revision
    this.release = props.release === null ? null : Object.freeze(props.release)
    Object.freeze(this)
  }

  static prepareCreation(input: unknown, now: Date) {
    const command = commandSchema.safeParse(input)

    if (!command.success || !Number.isSafeInteger(now.getTime())) {
      return new SystemAttachmentError("validation", "preservation_invalid", "保全の指定が不正です")
    }

    return Object.freeze(command.data)
  }

  static prepareRelease(input: unknown, now: Date) {
    const command = releaseCommandSchema.safeParse(input)

    if (!command.success || !Number.isSafeInteger(now.getTime())) {
      return new SystemAttachmentError(
        "validation",
        "preservation_release_invalid",
        "解除の指定が不正です",
      )
    }

    return Object.freeze(command.data)
  }

  static create(input: unknown): AttachmentPreservationEntity | SystemAttachmentError {
    const parsed = preservationSchema.safeParse(input)

    if (!parsed.success) {
      return new SystemAttachmentError("validation", "preservation_invalid", "保全の指定が不正です")
    }

    const value = parsed.data

    if (
      Date.parse(value.createdAt) < 0 ||
      (value.kind === "hold" && value.retainUntil !== null) ||
      (value.kind === "retention" &&
        (value.retainUntil === null ||
          Date.parse(value.retainUntil) <= Date.parse(value.createdAt))) ||
      (value.release === null
        ? value.revision !== 1
        : value.revision !== 2 ||
          value.kind !== "hold" ||
          Date.parse(value.release.at) < Date.parse(value.createdAt))
    ) {
      return new SystemAttachmentError(
        "validation",
        "preservation_period_invalid",
        "保全の期間または解除が不正です",
      )
    }

    return new AttachmentPreservationEntity(value)
  }

  matchesCreation(input: unknown): boolean {
    const command = commandSchema.safeParse(input)

    return (
      command.success &&
      JSON.stringify(command.data) === JSON.stringify(commandSchema.strip().parse(this))
    )
  }

  lift(input: unknown): AttachmentPreservationEntity | SystemAttachmentError {
    if (this.release !== null || this.kind !== "hold") {
      return new SystemAttachmentError(
        "validation",
        "preservation_release_conflict",
        "この保全は解除できません",
      )
    }

    return AttachmentPreservationEntity.create({
      ...this.fields(),
      revision: 2,
      release: input,
    })
  }

  audit(before: AttachmentPreservationEntity | null): SystemAuditEventValue | Error {
    return SystemAuditEventValue.restore({
      eventId: this.release?.auditEventId ?? this.auditEventId,
      actorAccountId: this.release?.actorAccountId ?? this.actorAccountId,
      action:
        this.release === null
          ? new SystemAuditActionValue({ name: "systemAttachmentPreservationCreated" }).value
          : new SystemAuditActionValue({ name: "systemAttachmentPreservationReleased" }).value,
      targetType: "system:attachment-preservation",
      targetId: this.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        required_permission_keys: ["system:admin"],
        principal_kind: "human",
        step_up: true,
      }),
      beforeJson: before === null ? null : JSON.stringify(before.fields()),
      afterJson: JSON.stringify(this.fields()),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(this.release?.at ?? this.createdAt),
    })
  }

  /** 監査に残す項目と並びを固定する。 */
  private fields(): Props {
    return {
      id: this.id,
      attachmentId: this.attachmentId,
      sha256: this.sha256,
      kind: this.kind,
      retainUntil: this.retainUntil,
      reason: this.reason,
      actorAccountId: this.actorAccountId,
      createdAt: this.createdAt,
      auditEventId: this.auditEventId,
      revision: this.revision,
      release: this.release,
    }
  }
}
