import { sourceFreezeFields } from "@open-base/core/system/record/lib/preservation/record-source-freeze-fields"
import { restoreAuditEvent } from "@open-base/core/system/audit/lib/events/restore-audit-event"
import type { SystemAuditEventProps } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  recordSourceFreezeCommandSchema,
  recordSourceFreezeSnapshotSchema,
} from "@open-base/core/system/record/lib/preservation/record-source-freeze"
import type { z } from "zod"

type Props = z.output<typeof recordSourceFreezeSnapshotSchema>

/** 一回の書込み停止と解除を残す。再停止は別IDとし、旧世代を再利用しない。 */
export class RecordSourceFreezeEntity {
  readonly id
  readonly sourceNamespace
  readonly ownerContext
  readonly actorAccountId
  readonly reason
  readonly createdAt
  readonly auditEventId
  readonly revision
  readonly release

  private constructor(props: Props) {
    this.id = props.id
    this.sourceNamespace = props.sourceNamespace
    this.ownerContext = props.ownerContext
    this.actorAccountId = props.actorAccountId
    this.reason = props.reason
    this.createdAt = props.createdAt
    this.auditEventId = props.auditEventId
    this.revision = props.revision
    this.release = props.release === null ? null : Object.freeze(props.release)
    Object.freeze(this)
  }

  static prepareChange(input: unknown, now: Date) {
    const command = recordSourceFreezeCommandSchema.safeParse(input)

    if (!command.success || !Number.isSafeInteger(now.getTime())) {
      return new Error("invalid source freeze command")
    }

    return Object.freeze(command.data)
  }

  matchesCreation(command: z.output<typeof recordSourceFreezeCommandSchema>) {
    return (
      this.id === command.id &&
      this.sourceNamespace === command.sourceNamespace &&
      this.ownerContext === command.ownerContext &&
      this.actorAccountId === command.actorAccountId &&
      this.reason === command.reason
    )
  }

  static create(input: unknown): RecordSourceFreezeEntity | Error {
    const parsed = recordSourceFreezeSnapshotSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    const value = parsed.data

    if (
      Date.parse(value.createdAt) < 0 ||
      value.actorAccountId.trim().length === 0 ||
      (value.release === null
        ? value.revision !== 1
        : value.revision !== 2 ||
          value.release.actorAccountId.trim().length === 0 ||
          value.release.auditEventId === value.auditEventId ||
          Date.parse(value.release.at) < Date.parse(value.createdAt))
    ) {
      return new Error("record source freeze history is invalid")
    }

    return new RecordSourceFreezeEntity(value)
  }

  lift(input: unknown): RecordSourceFreezeEntity | Error {
    if (this.release !== null) {
      return new Error("record source freeze is already released")
    }

    return RecordSourceFreezeEntity.create({
      ...sourceFreezeFields(this),
      revision: 2,
      release: input,
    })
  }

  audit(before: RecordSourceFreezeEntity | null): SystemAuditEventProps | Error {
    const release = this.release

    return restoreAuditEvent({
      eventId: release?.auditEventId ?? this.auditEventId,
      actorAccountId: release?.actorAccountId ?? this.actorAccountId,
      action:
        release === null
          ? SYSTEM_AUDIT_ACTIONS.systemRecordSourceFreezeCreated
          : SYSTEM_AUDIT_ACTIONS.systemRecordSourceFreezeReleased,
      targetType: "system:record-source-freeze",
      targetId: this.id,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        required_permission_keys: ["system:admin"],
        principal_kind: "human",
        step_up: true,
      }),
      beforeJson: before === null ? null : JSON.stringify(sourceFreezeFields(before)),
      afterJson: JSON.stringify(sourceFreezeFields(this)),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(release?.at ?? this.createdAt),
    })
  }

  matchesActiveGeneration(
    input: Readonly<{
      id: string
      sourceNamespace: string
      ownerContext: string
    }>,
  ): boolean {
    return (
      this.release === null &&
      this.id === input.id &&
      this.sourceNamespace === input.sourceNamespace &&
      this.ownerContext === input.ownerContext
    )
  }
}
