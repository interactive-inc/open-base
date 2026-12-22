import type { SystemIdentityLoginAuditAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-identity-login-audit.adapter"

export interface SystemIdentityLoginAuditPort {
  readonly recordDenied: SystemIdentityLoginAuditAdapter["recordDenied"]
}
