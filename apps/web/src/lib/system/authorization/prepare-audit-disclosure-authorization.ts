import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemD1Context } from "@open-base/core/lib/database/execution-context"
import type { SystemAuthorizationContext } from "@open-base/core/system/identity/configuration/system-context"
import { SystemHumanOperationAuthorizationAdapter } from "@open-base/core/system/authorization/infrastructure/adapters/iam/system-human-operation-authorization.adapter"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"

/** 開示設定の管理は現在の人の管理権限を要求し、変更時は再認証も固定する。 */
export async function prepareAuditDisclosureAuthorization(
  context: SystemD1Context & SystemAuthorizationContext,
  input: Readonly<{ now: Date; stepUpToken: string | null }>,
) {
  const proof = await new SystemHumanOperationAuthorizationAdapter(context).prepare({
    accountId: context.var.userId,
    tokenVersion: context.var.accountTokenVersion,
    sessionFamilyId: context.var.accountSessionFamilyId ?? null,
    permissions: ["system:admin"],
    now: input.now,
  })
  if (proof instanceof Error || proof === "forbidden") return proof
  if (input.stepUpToken === null) return proof.assertions
  const hash = await new SystemPrincipalSecretService().hashRawSecret(input.stepUpToken)
  if (hash instanceof Error) return hash
  return [
    ...proof.assertions,
    toD1Statement(
      context.env.DB,
      sql`SELECT CASE WHEN EXISTS (
    SELECT 1 FROM system_step_up_grants WHERE account_id = ${context.var.userId} AND token_hash = ${hash}
      AND issued_at <= ${input.now.getTime()} AND expires_at > ${input.now.getTime()} AND revoked_at IS NULL AND last_used_at <= ${input.now.getTime()}
    ) THEN 1 ELSE json_extract('{}', 'system_human_authorization_changed') END`,
    ),
  ]
}
