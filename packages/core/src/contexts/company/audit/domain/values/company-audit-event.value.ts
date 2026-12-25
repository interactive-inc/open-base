import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import {
  CompanyPayloadTooLargeError,
  CompanyValidationError,
} from "@open-base/core/company/kernel/domain/errors"
import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import type { SystemJsonValue } from "@open-base/core/system/audit/domain/values/system-json-value.value"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/canonical-system-json.value"
import { z } from "zod"

const MAX_JSON_BYTES = 65_536

const actionSchema = z.enum([
  "auth.session.login_succeeded",
  "auth.session.login_denied",
  "auth.session.refreshed",
  "auth.session.logout",
  "auth.session.reuse_detected",
  "auth.bootstrap.completed",
  "iam.role.created",
  "iam.role.updated",
  "iam.role.deleted",
  "iam.account.role_granted",
  "iam.account.role_revoked",
  "iam.account.status_changed",
  "iam.account.password_reset",
  "iam.identity.provisioned",
  "iam.identity.provision_updated",
  "auth.session.identity_login_succeeded",
  "auth.session.identity_login_denied",
  "auth.session.cli_login_succeeded",
  "auth.session.cli_login_denied",
  "auth.session.browser_login_succeeded",
  "employee.account.registered",
  "employee.account.retired",
  "employee.account.deleted",
  "employee.lifecycle.applied",
  "employee.lifecycle.corrected",
  "employee.lifecycle.read",
  "employee.lifecycle.read_all",
  "employee.lifecycle.denied",
  "employee.lifecycle.requested",
  "employee.lifecycle.request_withdrawn",
  "employee.archived",
  "employee.lifecycle.projections_rebuilt",
  "application.workflow.updated",
  "application.workflow.repaired",
  "application.delegation.created",
  "application.delegation.cancelled",
  "application.decision.approved",
  "application.decision.rejected",
  "governance.document.synced",
  "governance.review.submitted",
  "governance.review.decided",
  "governance.document.published",
  "governance.document.acknowledged",
  "governance.org_role.assigned",
  "governance.org_role.revoked",
  "governance.org_role.migration_completed",
  "audit.event.searched",
  "audit.event.read",
  "audit.event.exported",
])

const targetTypeSchema = z.enum([
  "session",
  "role",
  "account",
  "identity",
  "employee",
  "application_workflow",
  "application",
  "approval_delegation",
  "governance_document",
  "governance_version",
  "governance_org_role",
  "audit_event",
  "audit_export",
])

const outcomeSchema = z.enum(["succeeded", "denied", "failed"])

const requestContextSchema = z.strictObject({
  requestId: z.string().uuid(),
  clientName: z.enum(["web", "cli", "api", "system"]),
  clientIp: z.string().nullable(),
  externalRequestId: z.string().nullable(),
})

// 語彙と日時は、項目ごとの理由で断るため後から一つずつ確かめる。
const eventSchema = z.strictObject({
  actorAccountId: z
    .custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value))
    .nullable(),
  actorEmployeeId: z
    .string()
    .regex(/^\S{1,128}$/)
    .transform((value) => WorkforceIdValue.restore("employee", value))
    .nullable(),
  action: z.unknown(),
  target: z.unknown(),
  outcome: z.unknown(),
  reasonCode: z.string().nullable(),
  authorization: z.unknown().optional(),
  before: z.unknown().optional(),
  after: z.unknown().optional(),
  metadata: z.unknown().optional(),
  now: z.unknown(),
})

const targetSchema = z.strictObject({
  type: z.string().min(1),
  id: z.string().min(1).nullable(),
})

type Props = Readonly<{
  eventId: string
  requestId: string
  actorAccountId: AccountIdValue["value"] | null
  actorEmployeeId: EmployeeId | null
  action: z.infer<typeof actionSchema>
  targetType: z.infer<typeof targetTypeSchema>
  targetId: string | null
  outcome: z.infer<typeof outcomeSchema>
  reasonCode: string | null
  authorizationJson: string | null
  beforeJson: string | null
  afterJson: string | null
  metadataJson: string | null
  clientIp: string | null
  clientName: z.infer<typeof requestContextSchema>["clientName"]
  createdAt: number
}>

/** 記録する側が渡す事実。発生日時はDate、付帯する情報は値のまま受け取る。 */
type Input = Readonly<{
  actorAccountId: AccountIdValue["value"] | null
  actorEmployeeId: EmployeeId | null
  action: Props["action"]
  target: Readonly<{ type: Props["targetType"]; id: string | null }>
  outcome: Props["outcome"]
  reasonCode: string | null
  authorization?: SystemJsonValue
  before?: SystemJsonValue
  after?: SystemJsonValue
  metadata?: SystemJsonValue
  now: Date
}>

/** Companyの監査表へ追記する一件。閉じた語彙とEmployeeの文脈を、Systemの汎用の監査へ合わせる。 */
export class CompanyAuditEventValue {
  readonly eventId: Props["eventId"]
  readonly requestId: Props["requestId"]
  readonly actorAccountId: Props["actorAccountId"]
  readonly actorEmployeeId: Props["actorEmployeeId"]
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
    this.actorEmployeeId = props.actorEmployeeId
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

  private static serializeOptionalProjection(value: SystemJsonValue | undefined): string | null {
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

    if (new TextEncoder().encode(serialized.toString()).byteLength > MAX_JSON_BYTES) {
      throw new CompanyPayloadTooLargeError(
        "audit JSON exceeds the 64 KiB limit",
        "audit_payload_too_large",
      )
    }

    return serialized.toString()
  }

  static create(
    eventId: string,
    input: Input,
    context: z.infer<typeof requestContextSchema>,
  ): CompanyAuditEventValue {
    const eventInput = CompanyAuditEventValue.parseManagedValue(
      eventSchema,
      input,
      "audit event input is invalid",
      "audit_invalid_event",
    )

    const action = CompanyAuditEventValue.parseManagedValue(
      actionSchema,
      eventInput.action,
      "audit event action is invalid",
      "audit_invalid_action",
    )

    const target = CompanyAuditEventValue.parseManagedValue(
      targetSchema,
      eventInput.target,
      "audit event target is invalid",
      "audit_invalid_target",
    )

    const targetType = CompanyAuditEventValue.parseManagedValue(
      targetTypeSchema,
      target.type,
      "audit event target type is invalid",
      "audit_invalid_target_type",
    )

    const outcome = CompanyAuditEventValue.parseManagedValue(
      outcomeSchema,
      eventInput.outcome,
      "audit event outcome is invalid",
      "audit_invalid_outcome",
    )

    const requestContext = CompanyAuditEventValue.parseManagedValue(
      requestContextSchema,
      context,
      "audit request context is invalid",
      "audit_invalid_context",
    )

    const eventTime = CompanyAuditEventValue.parseManagedValue(
      z.date(),
      eventInput.now,
      "audit event time is invalid",
      "audit_invalid_timestamp",
    )

    const event = SystemAuditEventValue.create(eventId, {
      actorAccountId: eventInput.actorAccountId,
      action,
      targetType,
      targetId: target.id,
      outcome,
      reasonCode: eventInput.reasonCode,
      authorizationJson: CompanyAuditEventValue.serializeOptionalProjection(input.authorization),
      beforeJson: CompanyAuditEventValue.serializeOptionalProjection(input.before),
      afterJson: CompanyAuditEventValue.serializeOptionalProjection(input.after),
      metadataJson: CompanyAuditEventValue.serializeOptionalProjection(input.metadata),
      occurredAt: eventTime,
    })

    if (event instanceof Error) {
      throw new CompanyValidationError("audit event input is invalid", "audit_invalid_event", {
        cause: event,
      })
    }

    return new CompanyAuditEventValue({
      eventId: event.eventId,
      requestId: requestContext.requestId,
      actorAccountId: event.actorAccountId,
      actorEmployeeId: eventInput.actorEmployeeId,
      action,
      targetType,
      targetId: event.targetId,
      outcome: event.outcome,
      reasonCode: event.reasonCode,
      authorizationJson: event.authorizationJson,
      beforeJson: event.beforeJson,
      afterJson: event.afterJson,
      metadataJson: event.metadataJson,
      clientIp: requestContext.clientIp,
      clientName: requestContext.clientName,
      createdAt: Math.floor(event.occurredAtEpochMilliseconds / 1_000),
    })
  }
}
