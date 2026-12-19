import { SystemIdentityLoginAuditAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-identity-login-audit.adapter"

export type SystemIdentityLoginAuditPort = Pick<SystemIdentityLoginAuditAdapter, "recordDenied">

export function openSystemIdentityLoginAudit(
  ...args: ConstructorParameters<typeof SystemIdentityLoginAuditAdapter>
): SystemIdentityLoginAuditPort {
  const target = new SystemIdentityLoginAuditAdapter(...args)
  return Object.freeze({
    recordDenied: target.recordDenied.bind(target),
  })
}
