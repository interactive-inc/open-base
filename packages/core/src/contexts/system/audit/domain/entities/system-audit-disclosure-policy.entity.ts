import { z } from "zod"
import { SystemAuditActionValue } from "@open-base/core/system/audit/domain/values/system-audit-action.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { SystemAuditDisclosureError } from "@open-base/core/system/audit/domain/errors"

/** 開示の可否を項目ごとに決められる列。並びは伏せた項目を返す順になる。 */
const allFields = Object.freeze([
  "actor_account_id",
  "target_id",
  "reason_code",
  "authorization_json",
  "before_json",
  "after_json",
  "metadata_json",
] as const)

const allowedFields = z
  .array(z.enum(allFields))
  .max(allFields.length)
  .refine((values) => new Set(values).size === values.length)
  .transform((values) => values.toSorted())
  .readonly()

const labels = z
  .array(z.string().trim().min(1).max(100))
  .max(64)
  .refine((values) => new Set(values).size === values.length)
  .transform((values) => values.toSorted())
  .readonly()
  .nullable()

const commandSchema = z.strictObject({
  scope: z.union([z.literal("*"), z.uuid()]),
  commandId: z.uuid(),
  expectedRevision: z.number().int().nonnegative(),
  enabled: z.boolean(),
  allowedFields,
  allowedTargetTypes: labels,
  allowedPurposes: labels,
  expiresAt: z.iso
    .datetime()
    .transform((value) => new Date(value).toISOString())
    .nullable(),
  reason: z.string().trim().min(1).max(1000),
  actorAccountId: z.uuid(),
})

const policySchema = commandSchema.omit({ expectedRevision: true }).extend({
  revision: z.number().int().positive(),
  recordedAt: z.iso.datetime(),
  auditEventId: z.uuid(),
})

type Props = z.output<typeof policySchema>

/** 全体またはAccountごとの監査開示条件を、変更不能な版として記録する。 */
export class SystemAuditDisclosurePolicyEntity {
  static readonly fields = allFields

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
    const command = commandSchema.safeParse(input)

    if (!command.success || !Number.isSafeInteger(now.getTime()) || now.getTime() < 0) {
      return new SystemAuditDisclosureError("invalid")
    }

    return Object.freeze(command.data)
  }

  static create(input: unknown): SystemAuditDisclosurePolicyEntity | SystemAuditDisclosureError {
    const parsed = policySchema.safeParse(input)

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
    const parsed = commandSchema.safeParse(input)

    if (!parsed.success) {
      return false
    }

    const command = commandSchema.parse({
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

  audit(before: SystemAuditDisclosurePolicyEntity | null): SystemAuditEventValue | Error {
    return SystemAuditEventValue.restore({
      eventId: this.auditEventId,
      actorAccountId: this.actorAccountId,
      action: new SystemAuditActionValue({ name: "systemAuditDisclosurePublished" }).value,
      targetType: "system:audit-disclosure-policy",
      targetId: this.scope,
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: JSON.stringify({
        required_permission_keys: ["system:admin"],
        principal_kind: "human",
        step_up: true,
      }),
      beforeJson: before === null ? null : before.toAuditJson(),
      afterJson: this.toAuditJson(),
      metadataJson: null,
      occurredAtEpochMilliseconds: Date.parse(this.recordedAt),
    })
  }

  /** 監査に残す本文。保存済みの記録と文字列で照合するため、項目の順番を変えない。 */
  private toAuditJson(): string {
    return JSON.stringify({
      expiresAt: this.expiresAt,
      reason: this.reason,
      commandId: this.commandId,
      actorAccountId: this.actorAccountId,
      scope: this.scope,
      enabled: this.enabled,
      allowedFields: this.allowedFields,
      allowedTargetTypes: this.allowedTargetTypes,
      allowedPurposes: this.allowedPurposes,
      revision: this.revision,
      recordedAt: this.recordedAt,
      auditEventId: this.auditEventId,
    })
  }
}
