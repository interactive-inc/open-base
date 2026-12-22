import {
  type AuditJsonValue,
  type AuditOutcome,
  type CompanyAuditDetail,
  type CompanyAuditRecord,
  type CompanyAuditSummary,
  CompanyAuditRecordValue,
} from "@open-base/core/company/audit/domain/values/company-audit-record.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import {
  type AccountId,
  zAccountId,
} from "@open-base/core/system/identity/lib/authentication/account-id"
import type { EmployeeId } from "@open-base/core/company/kernel/lib/workforce-id"
import { zEmployeeId } from "@open-base/core/company/kernel/lib/workforce-id-validation"
import { z } from "zod"

export type AuditAction = z.infer<typeof CompanyAuditEventValue.auditActionSchema>
export type AuditTargetType = z.infer<typeof CompanyAuditEventValue.auditTargetTypeSchema>

export type AuditEventInput = Readonly<{
  actorAccountId: AccountId | null
  actorEmployeeId: EmployeeId | null
  action: AuditAction
  target: Readonly<{ type: AuditTargetType; id: string | null }>
  outcome: AuditOutcome
  reasonCode: string | null
  authorization?: AuditJsonValue
  before?: AuditJsonValue
  after?: AuditJsonValue
  metadata?: AuditJsonValue
  now: Date
}>

export type AuditEventRecord = CompanyAuditRecord & Readonly<{ actorEmployeeId: EmployeeId | null }>
export type AuditEventSummary = CompanyAuditSummary &
  Readonly<{ actorEmployeeId: EmployeeId | null }>
export type AuditEventDetail = CompanyAuditDetail & Readonly<{ actorEmployeeId: EmployeeId | null }>

type Props = AuditEventRecord

export class CompanyAuditEventValue {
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
  readonly actorEmployeeId: Props["actorEmployeeId"]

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
    this.actorEmployeeId = props.actorEmployeeId
    Object.freeze(this)
  }

  static readonly auditActionSchema = z.enum([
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

  static readonly auditTargetTypeSchema = z.enum([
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

  private static readonly actorAccountIdSchema = zAccountId.nullable()

  private static readonly actorEmployeeIdSchema = zEmployeeId.nullable()

  private static readonly eventEnvelopeSchema = z.strictObject({
    actorAccountId: CompanyAuditEventValue.actorAccountIdSchema,
    actorEmployeeId: CompanyAuditEventValue.actorEmployeeIdSchema,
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

  private static readonly targetShapeSchema = z.strictObject({
    type: z.string().min(1),
    id: z.string().min(1).nullable(),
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

  /** Company の閉じた語彙と Employee 文脈を System の汎用監査エンベロープへ合成する。 */
  static create(
    eventId: string,
    input: AuditEventInput,
    context: Parameters<typeof CompanyAuditRecordValue.create>[2],
  ): AuditEventRecord {
    const eventInput = CompanyAuditEventValue.parseManagedValue(
      CompanyAuditEventValue.eventEnvelopeSchema,
      input,
      "audit event input is invalid",
      "audit_invalid_event",
    )
    const action = CompanyAuditEventValue.parseManagedValue(
      CompanyAuditEventValue.auditActionSchema,
      eventInput.action,
      "audit event action is invalid",
      "audit_invalid_action",
    )
    const target = CompanyAuditEventValue.parseManagedValue(
      CompanyAuditEventValue.targetShapeSchema,
      eventInput.target,
      "audit event target is invalid",
      "audit_invalid_target",
    )
    const targetType = CompanyAuditEventValue.parseManagedValue(
      CompanyAuditEventValue.auditTargetTypeSchema,
      target.type,
      "audit event target type is invalid",
      "audit_invalid_target_type",
    )
    const outcome = CompanyAuditEventValue.parseManagedValue(
      CompanyAuditRecordValue.auditOutcomeSchema,
      eventInput.outcome,
      "audit event outcome is invalid",
      "audit_invalid_outcome",
    )

    const record = CompanyAuditRecordValue.create(
      eventId,
      {
        actorAccountId: eventInput.actorAccountId,
        action,
        target: { type: targetType, id: target.id },
        outcome,
        reasonCode: eventInput.reasonCode,
        authorization: input.authorization,
        before: input.before,
        after: input.after,
        metadata: input.metadata,
        now: input.now,
      },
      context,
    )

    return new CompanyAuditEventValue({ ...record, actorEmployeeId: eventInput.actorEmployeeId })
  }
}
