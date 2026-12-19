import { createOidcAudit } from "@open-base/core/system/identity/domain/policies/create-oidc-audit.policy"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/domain/catalogs/audit/system-audit-action.catalog"
import type { AccountId } from "@open-base/core/system/identity/domain/schemas/iam/account-id.schema"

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
  return createOidcAudit({
    accountId: input.accountId,
    action: SYSTEM_AUDIT_ACTIONS.authOidcTokenExchange,
    outcome: "succeeded",
    reasonCode: null,
    authorization: null,
    metadata: { issuer: input.issuer, clientId: input.clientId, scope: input.scope },
    occurredAt: input.occurredAt,
  })
}
