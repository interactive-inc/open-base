import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"
import type { SystemJsonValue } from "@open-base/core/system/audit/domain/values/audit/system-json-value.value"
import {
  CompanyPayloadTooLargeError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import { z } from "zod"

export type AuditOutcome = z.infer<typeof CompanyAuditRecordValue.auditOutcomeSchema>
type AuditClientName = z.infer<typeof CompanyAuditRecordValue.auditClientNameSchema>
type AuditRequestContext = z.infer<typeof CompanyAuditRecordValue.auditRequestContextSchema>
export type AuditJsonValue = SystemJsonValue

/** Company監査表へ投影するrequest文脈付きrecord。System永続化モデルとは共有しない。 */
export type CompanyAuditRecord = Readonly<{
  eventId: string
  requestId: string
  actorAccountId: AccountId | null
  action: string
  targetType: string
  targetId: string | null
  outcome: AuditOutcome
  reasonCode: string | null
  authorizationJson: string | null
  beforeJson: string | null
  afterJson: string | null
  metadataJson: string | null
  clientIp: string | null
  clientName: AuditClientName
  createdAt: number
}>

type CompanyAuditRecordInput = Readonly<{
  actorAccountId: AccountId | null
  action: string
  target: Readonly<{ type: string; id: string | null }>
  outcome: AuditOutcome
  reasonCode: string | null
  authorization?: AuditJsonValue
  before?: AuditJsonValue
  after?: AuditJsonValue
  metadata?: AuditJsonValue
  now: Date
}>

export type CompanyAuditSummary = Readonly<{
  eventId: string
  requestId: string
  actorAccountId: AccountId | null
  action: string
  targetType: string | null
  targetId: string | null
  outcome: AuditOutcome
  reasonCode: string | null
  clientName: AuditClientName
  createdAt: number
}>

export type CompanyAuditDetail = CompanyAuditSummary &
  Readonly<{
    authorizationJson: string | null
    beforeJson: string | null
    afterJson: string | null
    metadataJson: string | null
    clientIp: string | null
  }>

type Props = CompanyAuditRecord

export class CompanyAuditRecordValue {
  readonly eventId: Props["eventId"]
  readonly requestId: Props["requestId"]
  readonly actorAccountId: Props["actorAccountId"]
  readonly action: Props["action"]
  readonly targetType: Props["targetType"]
  readonly targetId: Props["targetId"]
  readonly outcome: Props["outcome"]
  readonly reasonCode: Props["reasonCode"]
  readonly authorizationJson: Props["authorizationJson"]
  readonly beforeJson: Props["beforeJson"]
  readonly afterJson: Props["afterJson"]
  readonly metadataJson: Props["metadataJson"]
  readonly clientIp: Props["clientIp"]
  readonly clientName: Props["clientName"]
  readonly createdAt: Props["createdAt"]

  private constructor(props: Props) {
    this.eventId = props.eventId
    this.requestId = props.requestId
    this.actorAccountId = props.actorAccountId
    this.action = props.action
    this.targetType = props.targetType
    this.targetId = props.targetId
    this.outcome = props.outcome
    this.reasonCode = props.reasonCode
    this.authorizationJson = props.authorizationJson
    this.beforeJson = props.beforeJson
    this.afterJson = props.afterJson
    this.metadataJson = props.metadataJson
    this.clientIp = props.clientIp
    this.clientName = props.clientName
    this.createdAt = props.createdAt
    Object.freeze(this)
  }

  static readonly auditOutcomeSchema = z.enum(["succeeded", "denied", "failed"])

  static readonly auditClientNameSchema = z.enum(["web", "cli", "api", "system"])

  static readonly auditRequestContextSchema = z.strictObject({
    requestId: z.string().uuid(),
    clientName: CompanyAuditRecordValue.auditClientNameSchema,
    clientIp: z.string().nullable(),
    externalRequestId: z.string().nullable(),
  })

  private static readonly actorIdSchema = zAccountId.nullable()

  private static readonly actionSchema = z
    .string()
    .regex(/^[a-z][a-z0-9_]*(?:\.[a-z][a-z0-9_]*)+$/u)

  private static readonly targetTypeSchema = z.string().regex(/^[a-z][a-z0-9_]*$/u)

  private static readonly targetSchema = z.strictObject({
    type: CompanyAuditRecordValue.targetTypeSchema,
    id: z.string().min(1).nullable(),
  })

  private static readonly eventTimeSchema = z.date()

  private static readonly eventEnvelopeSchema = z.strictObject({
    actorAccountId: CompanyAuditRecordValue.actorIdSchema,
    action: CompanyAuditRecordValue.actionSchema,
    target: CompanyAuditRecordValue.targetSchema,
    outcome: CompanyAuditRecordValue.auditOutcomeSchema,
    reasonCode: z.string().nullable(),
    authorization: z.unknown().optional(),
    before: z.unknown().optional(),
    after: z.unknown().optional(),
    metadata: z.unknown().optional(),
    now: z.unknown(),
  })

  private static parseManagedValue<Output>(
    schema: z.ZodType<Output>,
    value: unknown,
    message: string,
    code: string,
  ): Output {
    let parsed: ReturnType<typeof schema.safeParse>

    try {
      parsed = schema.safeParse(value)
    } catch (error) {
      throw new CompanyValidationError(message, code, { cause: error })
    }

    if (!parsed.success) {
      throw new CompanyValidationError(message, code, { cause: parsed.error })
    }

    return parsed.data
  }

  private static serializeOptionalProjection(value: AuditJsonValue | undefined): string | null {
    if (value === undefined) {
      return null
    }

    const serialized = CanonicalSystemJsonValue.create(value)

    if (serialized instanceof Error) {
      throw new CompanyValidationError(
        "audit JSON contains an unsupported value",
        "audit_invalid_json",
        {
          cause: serialized,
        },
      )
    }

    if (new TextEncoder().encode(serialized.toString()).byteLength > 65_536) {
      throw new CompanyPayloadTooLargeError(
        "audit JSON exceeds the 64 KiB limit",
        "audit_payload_too_large",
      )
    }

    return serialized.toString()
  }

  /** Account を主体とする汎用の append-only 監査エンベロープを生成する。 */
  static create(
    eventId: string,
    input: CompanyAuditRecordInput,
    context: AuditRequestContext,
  ): CompanyAuditRecord {
    const eventInput = CompanyAuditRecordValue.parseManagedValue(
      CompanyAuditRecordValue.eventEnvelopeSchema,
      input,
      "audit event input is invalid",
      "audit_invalid_event",
    )

    const auditContext = CompanyAuditRecordValue.parseManagedValue(
      CompanyAuditRecordValue.auditRequestContextSchema,
      context,
      "audit request context is invalid",
      "audit_invalid_context",
    )

    const eventTime = CompanyAuditRecordValue.parseManagedValue(
      CompanyAuditRecordValue.eventTimeSchema,
      eventInput.now,
      "audit event time is invalid",
      "audit_invalid_timestamp",
    )

    const timestamp = Date.prototype.getTime.call(eventTime)

    if (!Number.isFinite(timestamp)) {
      throw new CompanyValidationError("audit event time is invalid", "audit_invalid_timestamp")
    }

    const event = createAuditEvent(eventId, {
      actorAccountId: eventInput.actorAccountId,
      action: eventInput.action,
      targetType: eventInput.target.type,
      targetId: eventInput.target.id,
      outcome: eventInput.outcome,
      reasonCode: eventInput.reasonCode,
      authorizationJson: CompanyAuditRecordValue.serializeOptionalProjection(input.authorization),
      beforeJson: CompanyAuditRecordValue.serializeOptionalProjection(input.before),
      afterJson: CompanyAuditRecordValue.serializeOptionalProjection(input.after),
      metadataJson: CompanyAuditRecordValue.serializeOptionalProjection(input.metadata),
      occurredAt: eventTime,
    })

    if (event instanceof Error) {
      throw new CompanyValidationError("audit event input is invalid", "audit_invalid_event", {
        cause: event,
      })
    }

    return new CompanyAuditRecordValue({
      eventId: event.eventId,
      requestId: auditContext.requestId,
      actorAccountId: eventInput.actorAccountId,
      action: event.action,
      targetType: event.targetType,
      targetId: event.targetId,
      outcome: event.outcome,
      reasonCode: event.reasonCode,
      authorizationJson: event.authorizationJson,
      beforeJson: event.beforeJson,
      afterJson: event.afterJson,
      metadataJson: event.metadataJson,
      clientIp: auditContext.clientIp,
      clientName: auditContext.clientName,
      createdAt: Math.floor(event.occurredAtEpochMilliseconds / 1_000),
    })
  }
}
