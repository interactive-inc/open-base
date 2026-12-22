import { auditDisclosurePolicyFields } from "@open-base/core/system/audit/lib/events/system-audit-disclosure-policy-fields"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import {
  auditDisclosureCommandSchema,
  auditDisclosurePolicySchema,
} from "@open-base/core/system/audit/lib/events/system-audit-disclosure-policy"
import type { z } from "zod"
import { SystemAuditEventEntity } from "@open-base/core/system/audit/domain/entities/system-audit-event.entity"
import { SystemAuditDisclosureError } from "@open-base/core/system/audit/domain/errors"

type Props = z.output<typeof auditDisclosurePolicySchema>

/** 全体またはAccountごとの監査開示条件を、変更不能な版として記録する。 */
export class SystemAuditDisclosurePolicyEntity {
  readonly expiresAt
  readonly reason
  readonly commandId
  readonly actorAccountId
  readonly scope
  readonly enabled
  readonly allowedFields
  readonly allowedTargetTypes
  readonly allowedPurposes
  readonly revision
  readonly recordedAt
  readonly auditEventId

  private constructor(props: Props) {
    this.expiresAt = props.expiresAt
    this.reason = props.reason
    this.commandId = props.commandId
    this.actorAccountId = props.actorAccountId
    this.scope = props.scope
    this.enabled = props.enabled
    this.allowedFields = Object.freeze(props.allowedFields)

    this.allowedTargetTypes =
      props.allowedTargetTypes === null ? null : Object.freeze(props.allowedTargetTypes)

    this.allowedPurposes =
      props.allowedPurposes === null ? null : Object.freeze(props.allowedPurposes)

    this.revision = props.revision
    this.recordedAt = props.recordedAt
    this.auditEventId = props.auditEventId
    Object.freeze(this)
  }

  static preparePublication(input: unknown, now: Date) {
    const command = auditDisclosureCommandSchema.safeParse(input)

    if (!command.success || !Number.isSafeInteger(now.getTime()) || now.getTime() < 0) {
      return new SystemAuditDisclosureError("invalid")
    }

    return Object.freeze(command.data)
  }

  static create(input: unknown): SystemAuditDisclosurePolicyEntity | SystemAuditDisclosureError {
    const parsed = auditDisclosurePolicySchema.safeParse(input)

    if (!parsed.success) {
      return new SystemAuditDisclosureError("invalid", parsed.error)
    }

    if (
      Date.parse(parsed.data.recordedAt) < 0 ||
      (parsed.data.expiresAt !== null &&
        Date.parse(parsed.data.expiresAt) <= Date.parse(parsed.data.recordedAt))
    ) {
      return new SystemAuditDisclosureError("invalid")
    }

    return new SystemAuditDisclosurePolicyEntity(parsed.data)
  }

  matches(input: unknown): boolean {
    const parsed = auditDisclosureCommandSchema.safeParse(input)

    if (!parsed.success) {
      return false
    }

    const command = auditDisclosureCommandSchema.parse({
      scope: this.scope,
      commandId: this.commandId,
      expectedRevision: this.revision - 1,
      enabled: this.enabled,
      allowedFields: this.allowedFields,
      allowedTargetTypes: this.allowedTargetTypes,
      allowedPurposes: this.allowedPurposes,
      expiresAt: this.expiresAt,
      reason: this.reason,
      actorAccountId: this.actorAccountId,
    })

    return JSON.stringify(command) === JSON.stringify(parsed.data)
  }

  audit(before: SystemAuditDisclosurePolicyEntity | null): SystemAuditEventEntity | Error {
    return SystemAuditEventEntity.restore({
      eventId: this.auditEventId,
      actorAccountId: this.actorAccountId,
      action: SYSTEM_AUDIT_ACTIONS.systemAuditDisclosurePublished,
      targetType: "system:audit-disclosure-policy",
      targetId: this.scope,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        required_permission_keys: ["system:admin"],
        principal_kind: "human",
        step_up: true,
      }),
      beforeJson: before === null ? null : JSON.stringify(auditDisclosurePolicyFields(before)),
      afterJson: JSON.stringify(auditDisclosurePolicyFields(this)),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(this.recordedAt),
    })
  }
}
