import { createContext } from "@open-base/core/lib/database/execution-context"
import { SystemPasswordLoginAuditAdapter } from "@open-base/core/system/audit/infrastructure/adapters/audit/system-password-login-audit.adapter"

/** passwordログインの拒否をSystem監査へ記録する。 */
export function recordDeniedSystemPasswordLogin(
  database: D1Database,
  reasonCode: string,
  occurredAt: Date,
) {
  return new SystemPasswordLoginAuditAdapter(createContext(database)).recordDenied(
    reasonCode,
    occurredAt,
  )
}
