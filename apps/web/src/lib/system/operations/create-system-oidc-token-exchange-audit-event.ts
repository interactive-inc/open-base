import { CreateOidcAuditService } from "@open-base/core/system/identity/domain/services/create-oidc-audit.service"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

const createOidcAuditService = new CreateOidcAuditService()

/** OIDC の認可コードを token に交換できた事実を、交換した本人のアカウントの監査として作る。 */
export function createSystemOidcTokenExchangeAuditEvent(
  input: Readonly<{
    accountId: AccountId
    issuer: string
    clientId: string
    scope: string
    occurredAt: Date
  }>,
) {
  return createOidcAuditService.create(crypto.randomUUID(), {
    accountId: input.accountId,
    action: SYSTEM_AUDIT_ACTIONS.authOidcTokenExchange,
    outcome: "succeeded",
    reasonCode: null,
    authorization: null,
    metadata: { issuer: input.issuer, clientId: input.clientId, scope: input.scope },
    occurredAt: input.occurredAt,
  })
}
