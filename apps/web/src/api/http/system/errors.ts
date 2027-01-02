import { AttachmentPurgeError } from "@open-base/core/attachment/attachment/application/errors"
import type { SystemAttachmentError } from "@open-base/core/attachment/attachment/domain/errors"
import { HTTPException } from "hono/http-exception"

type SystemHTTPExceptionStatus =
  | 400
  | 401
  | 403
  | 404
  | 405
  | 409
  | 411
  | 413
  | 415
  | 416
  | 422
  | 423
  | 429
  | 500
  | 502
  | 503

export type SystemHTTPExceptionProps = Readonly<{
  status: SystemHTTPExceptionStatus
  code: string
  detail: string
  metadata?: Readonly<Record<string, unknown>>
  cause?: unknown
}>

type SystemApplicationFailure = Readonly<{
  status: SystemHTTPExceptionStatus
  body: Readonly<{ error: string; message: string } & Record<string, unknown>>
}>

/** SystemのHTTP境界で検出した失敗。JSONへの変換はAPIのonErrorだけが行う。 */
export class SystemHTTPException extends HTTPException {
  readonly code: string
  readonly detail: string
  readonly metadata: Readonly<Record<string, unknown>>

  constructor(props: SystemHTTPExceptionProps) {
    super(props.status, {
      message: props.detail,
      ...(props.cause === undefined ? {} : { cause: props.cause }),
    })

    this.name = new.target.name
    this.code = props.code
    this.detail = props.detail
    this.metadata = props.metadata ?? {}
  }
}

export class SystemAttachmentPreservationHttpError extends SystemHTTPException {
  constructor(props: SystemHTTPExceptionProps) {
    super(props)
  }
}

export class SystemAuditDisclosureHttpError extends SystemHTTPException {
  constructor(props: SystemHTTPExceptionProps) {
    super(props)
  }
}

export class SystemAccountConflictError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "account_conflict", detail: "account conflict" })
  }
}

export class SystemAccountNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "account_not_found", detail: "account not found" })
  }
}

export class SystemAccountUnavailableError extends SystemHTTPException {
  constructor() {
    super({ status: 503, code: "account_unavailable", detail: "account service unavailable" })
  }
}

export class SystemAlreadyInitializedError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "already_initialized", detail: "already initialized" })
  }
}

export class SystemApplicationError extends SystemHTTPException {
  constructor(error: SystemApplicationFailure) {
    const { error: code, message: detail, ...metadata } = error.body

    super({
      status: error.status,
      code,
      detail,
      metadata,
      cause: error,
    })
  }
}

export class SystemAttachmentInternalError extends SystemHTTPException {
  constructor(props: { code: string; detail: string; cause?: unknown }) {
    super({ status: 500, ...props })
  }
}

export class SystemAttachmentLengthRequiredError extends SystemHTTPException {
  constructor() {
    super({
      status: 411,
      code: "attachment_length_required",
      detail: "send the file as the request body with Content-Length",
    })
  }
}

export class SystemAttachmentPurgeUnavailableError extends SystemHTTPException {
  /** 途中まで消した掃除は、消した数と残った添付を応答に入れる。 */
  constructor(cause?: unknown) {
    super({
      status: 503,
      code: "attachment_purge_unavailable",
      detail: "attachment purge unavailable",
      metadata:
        cause instanceof AttachmentPurgeError
          ? { purged_count: cause.purgedIds.length, failed_attachment_ids: cause.failedIds }
          : {},
      cause,
    })
  }
}

export class SystemAttachmentReadError extends SystemHTTPException {
  constructor(cause: SystemAttachmentError) {
    super({
      status:
        cause.kind === "range_not_satisfiable"
          ? 416
          : cause.kind === "unavailable" || cause.kind === "unexpected"
            ? 503
            : 404,
      code: cause.code,
      detail: cause.message,
      cause,
    })
  }
}

export class SystemAttachmentUnavailableError extends SystemHTTPException {
  constructor(props: { code?: string; detail?: string; cause?: unknown } = {}) {
    super({
      status: 503,
      code: props.code ?? "attachment_unavailable",
      detail: props.detail ?? "attachment service unavailable",
      cause: props.cause,
    })
  }
}

export class SystemAttachmentValidationError extends SystemHTTPException {
  constructor(props: { code: string; detail: string; cause?: unknown }) {
    super({ status: 400, ...props })
  }
}

export class SystemAuditEventNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "audit_event_not_found", detail: "audit event not found" })
  }
}

export class SystemAuditUnavailableError extends SystemHTTPException {
  constructor() {
    super({ status: 503, code: "audit_unavailable", detail: "audit service unavailable" })
  }
}

export class SystemBatchUnavailableError extends SystemHTTPException {
  constructor(cause?: unknown) {
    super({
      status: 503,
      code: "batch_unavailable",
      detail: "batch job history is unavailable",
      cause,
    })
  }
}

export class SystemAuthenticationRateLimitedError extends SystemHTTPException {
  constructor() {
    super({ status: 429, code: "authentication_rate_limited", detail: "too many requests" })
  }
}

export class SystemBootstrapCredentialInvalidError extends SystemHTTPException {
  constructor() {
    super({ status: 401, code: "invalid_credential", detail: "invalid bootstrap credential" })
  }
}

export class SystemBootstrapInputInvalidError extends SystemHTTPException {
  constructor(code: string) {
    super({ status: 400, code, detail: "invalid bootstrap input" })
  }
}

export class SystemBootstrapUnavailableError extends SystemHTTPException {
  constructor() {
    super({ status: 503, code: "bootstrap_unavailable", detail: "bootstrap service unavailable" })
  }
}

export class SystemCredentialsInvalidError extends SystemHTTPException {
  constructor() {
    super({ status: 401, code: "invalid_credentials", detail: "invalid credentials" })
  }
}

export class SystemForbiddenError extends SystemHTTPException {
  constructor() {
    super({ status: 403, code: "forbidden", detail: "forbidden" })
  }
}

export class SystemIAMUnavailableError extends SystemHTTPException {
  constructor() {
    super({ status: 503, code: "iam_unavailable", detail: "IAM service unavailable" })
  }
}

export class SystemIdentityConflictError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "identity_conflict", detail: "identity conflict" })
  }
}

export class SystemIdentityInvalidError extends SystemHTTPException {
  constructor() {
    super({ status: 400, code: "invalid_identity", detail: "invalid identity" })
  }
}

export class SystemIdentityNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "identity_not_found", detail: "identity not found" })
  }
}

export class SystemIdentityUnavailableError extends SystemHTTPException {
  constructor() {
    super({ status: 503, code: "identity_unavailable", detail: "identity service unavailable" })
  }
}

export class SystemApplicationInvalidError extends SystemHTTPException {
  constructor(cause?: unknown) {
    super({ status: 400, code: "invalid_application", detail: "invalid application", cause })
  }
}

export class SystemApplicationConflictError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "application_conflict", detail: "application conflict" })
  }
}

export class SystemApplicationNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "application_not_found", detail: "application not found" })
  }
}

export class SystemPermissionUnregisteredError extends SystemHTTPException {
  constructor(permissionKeys: ReadonlyArray<string>) {
    super({
      status: 422,
      code: "permission_unregistered",
      detail: "application permission is not registered",
      metadata: { permission_keys: permissionKeys },
    })
  }
}

export class SystemIntegrationInvalidError extends SystemHTTPException {
  constructor(cause?: unknown) {
    super({
      status: 400,
      code: "integration_invalid",
      detail: "integration input is invalid",
      cause,
    })
  }
}

export class SystemIntegrationConflictError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "integration_conflict", detail: "integration conflict" })
  }
}

export class SystemIntegrationNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "integration_not_found", detail: "integration record not found" })
  }
}

export class SystemIntegrationUnavailableError extends SystemHTTPException {
  constructor(cause?: unknown) {
    super({
      status: 503,
      code: "integration_unavailable",
      detail: "integration service unavailable",
      cause,
    })
  }
}

export class SystemPrincipalConflictError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "principal_conflict", detail: "principal conflict" })
  }
}

export class SystemPrincipalInvalidError extends SystemHTTPException {
  constructor(cause?: unknown) {
    super({ status: 400, code: "principal_invalid", detail: "principal input is invalid", cause })
  }
}

export class SystemPrincipalNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "principal_not_found", detail: "principal not found" })
  }
}

export class SystemPrincipalUnavailableError extends SystemHTTPException {
  constructor(cause?: unknown) {
    super({ status: 503, code: "principal_unavailable", detail: "principal unavailable", cause })
  }
}

export class SystemStepUpRequiredError extends SystemHTTPException {
  constructor() {
    super({ status: 403, code: "step_up_required", detail: "step-up authentication required" })
  }
}

export class SystemInternalServerError extends SystemHTTPException {
  constructor(cause: unknown) {
    super({
      status: 500,
      code: "internal_server_error",
      detail: "処理に失敗しました。",
      cause,
    })
  }
}

export class SystemInvalidSessionError extends SystemHTTPException {
  constructor() {
    super({ status: 401, code: "invalid_session", detail: "invalid session" })
  }
}

export class SystemLastActiveIdentityError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "last_active_identity", detail: "last active identity" })
  }
}

export class SystemLastRootAccountError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "last_root", detail: "last root account" })
  }
}

export class SystemLastRootBindingError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "last_root", detail: "last root binding" })
  }
}

export class SystemLastRootIdentityError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "last_root", detail: "last root identity" })
  }
}

export class SystemManagedRoleImmutableError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "managed_role", detail: "managed role is immutable" })
  }
}

export class SystemNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "not_found", detail: "not found" })
  }
}

export class SystemNotificationInvalidError extends SystemHTTPException {
  constructor() {
    super({ status: 400, code: "invalid_notification", detail: "invalid notification" })
  }
}

export class SystemNotificationNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "notification_not_found", detail: "notification not found" })
  }
}

export class SystemNotificationRecipientNotFoundError extends SystemHTTPException {
  constructor() {
    super({
      status: 404,
      code: "notification_recipient_not_found",
      detail: "notification recipient not found",
    })
  }
}

export class SystemNotificationTransitionInvalidError extends SystemHTTPException {
  constructor() {
    super({
      status: 409,
      code: "invalid_notification_transition",
      detail: "invalid notification transition",
    })
  }
}

export class SystemNotificationUnavailableError extends SystemHTTPException {
  constructor() {
    super({
      status: 503,
      code: "notification_unavailable",
      detail: "notification service unavailable",
    })
  }
}

export class SystemPasswordCredentialNotFoundError extends SystemHTTPException {
  constructor() {
    super({
      status: 404,
      code: "password_credential_not_found",
      detail: "password credential not found",
    })
  }
}

export class SystemPasswordInvalidError extends SystemHTTPException {
  constructor() {
    super({ status: 400, code: "invalid_password", detail: "invalid password" })
  }
}

export class SystemPasswordUnavailableError extends SystemHTTPException {
  constructor() {
    super({ status: 503, code: "password_unavailable", detail: "password service unavailable" })
  }
}

export class SystemRoleBindingConflictError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "role_binding_conflict", detail: "role binding conflict" })
  }
}

export class SystemRoleBindingInvalidError extends SystemHTTPException {
  constructor() {
    super({ status: 400, code: "invalid_role_binding", detail: "invalid role binding" })
  }
}

export class SystemRoleBindingNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "role_binding_not_found", detail: "role binding not found" })
  }
}

export class SystemRoleConflictError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "role_conflict", detail: "role conflict" })
  }
}

/** グループに付いたロールへ、ほかの人にロールを割り当てる権限を足そうとした。 */
export class SystemRoleGrantsRolesError extends SystemHTTPException {
  constructor() {
    super({
      status: 409,
      code: "role_grants_roles",
      detail: "a role given to a group cannot grant roles to others",
    })
  }
}

export class SystemRoleInUseError extends SystemHTTPException {
  constructor() {
    super({ status: 409, code: "role_in_use", detail: "role is in use" })
  }
}

export class SystemRoleInvalidError extends SystemHTTPException {
  constructor() {
    super({ status: 400, code: "invalid_role", detail: "invalid role" })
  }
}

export class SystemRoleNotFoundError extends SystemHTTPException {
  constructor() {
    super({ status: 404, code: "role_not_found", detail: "role not found" })
  }
}

export class SystemSelfAssignmentForbiddenError extends SystemHTTPException {
  constructor() {
    super({ status: 403, code: "self_assignment", detail: "self assignment is forbidden" })
  }
}

export class SystemSessionUnavailableError extends SystemHTTPException {
  constructor(cause?: unknown) {
    super({
      status: 503,
      code: "session_unavailable",
      detail: "session service unavailable",
      ...(cause === undefined ? {} : { cause }),
    })
  }
}
