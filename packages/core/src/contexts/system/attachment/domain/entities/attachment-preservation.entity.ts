import { restoreAuditEvent } from "@open-base/core/system/audit/lib/events/restore-audit-event"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  attachmentPreservationCommandSchema,
  attachmentPreservationFields,
  attachmentPreservationSnapshotSchema,
} from "@open-base/core/system/attachment/lib/attachments/attachment-preservation"
import { SystemAttachmentError } from "@open-base/core/system/attachment/domain/errors"
import { z } from "zod"

const attachmentPreservationReleaseCommandSchema = z.strictObject({
  id: z.uuid().lowercase(),
  attachmentId: z.string().min(1).max(64),
  operationId: z.uuid(),
  expectedRevision: z.literal(1),
  reason: z.string().trim().min(1).max(1000),
  actorAccountId: z.string().min(1).max(255),
})

type Props = z.output<typeof attachmentPreservationSnapshotSchema>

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
    const command = attachmentPreservationCommandSchema.safeParse(input)

    if (!command.success || !Number.isSafeInteger(now.getTime())) {
      return new SystemAttachmentError("validation", "preservation_invalid", "保全の指定が不正です")
    }

    return Object.freeze(command.data)
  }

  static prepareRelease(input: unknown, now: Date) {
    const command = attachmentPreservationReleaseCommandSchema.safeParse(input)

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
    const parsed = attachmentPreservationSnapshotSchema.safeParse(input)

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
    const command = attachmentPreservationCommandSchema.safeParse(input)

    return (
      command.success &&
      JSON.stringify(command.data) ===
        JSON.stringify(attachmentPreservationCommandSchema.strip().parse(this))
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
      ...attachmentPreservationFields(this),
      revision: 2,
      release: input,
    })
  }

  audit(before: AttachmentPreservationEntity | null): SystemAuditEventProps | Error {
    const release = this.release

    return restoreAuditEvent({
      eventId: release?.auditEventId ?? this.auditEventId,
      actorAccountId: release?.actorAccountId ?? this.actorAccountId,
      action:
        release === null
          ? SYSTEM_AUDIT_ACTIONS.systemAttachmentPreservationCreated
          : SYSTEM_AUDIT_ACTIONS.systemAttachmentPreservationReleased,
      targetType: "system:attachment-preservation",
      targetId: this.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        required_permission_keys: ["system:admin"],
        principal_kind: "human",
        step_up: true,
      }),
      beforeJson: before === null ? null : JSON.stringify(attachmentPreservationFields(before)),
      afterJson: JSON.stringify(attachmentPreservationFields(this)),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(release?.at ?? this.createdAt),
    })
  }
}
