import { DomainError } from "@open-base/core/lib/errors"

export type SystemAuditJsonErrorCode = "invalid_json" | "payload_too_large"

export function toSystemAuditJsonErrorMessage(code: SystemAuditJsonErrorCode): string {
  return code === "payload_too_large"
    ? "system audit JSON exceeds the 64 KiB limit"
    : "system audit JSON contains an unsupported value"
}

export class InvalidSystemAuditEventError extends DomainError {
  readonly code = "invalid_system_audit_event"

  constructor(cause?: unknown) {
    super("System audit event is not canonical", cause === undefined ? {} : { cause })
    this.name = "InvalidSystemAuditEventError"
  }
}

export class SystemAuditDisclosureError extends DomainError {
  constructor(
    readonly kind: "invalid" | "conflict" | "forbidden" | "unavailable",
    cause?: unknown,
  ) {
    super(`audit_disclosure_${kind}`, { cause })
    this.name = "SystemAuditDisclosureError"
    Object.freeze(this)
  }
}

export class SystemAuditJsonError extends DomainError {
  readonly code: SystemAuditJsonErrorCode

  constructor(code: SystemAuditJsonErrorCode, options?: ErrorOptions) {
    super(toSystemAuditJsonErrorMessage(code), options)
    this.name = "SystemAuditJsonError"
    this.code = code
    Object.freeze(this)
  }
}

/** 保全記録の個別開示設定が対象・主体・操作・用途を許可していない。 */
