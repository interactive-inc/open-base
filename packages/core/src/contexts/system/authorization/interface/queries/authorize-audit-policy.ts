import { OpenPrincipalSecrets } from "@open-base/core/system/identity/interface/operations/open-principal-secrets"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

export class AuthorizeAuditPolicy {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }
  async execute(
    input: Readonly<{
      accountId: string
      tokenVersion: number
      sessionFamilyId: string | null
      now: Date
      stepUpToken: string | null
    }>,
  ) {
    const proof = await new AuthorizeHumanOperation(this.c).execute({
      accountId: input.accountId,
      tokenVersion: input.tokenVersion,
      sessionFamilyId: input.sessionFamilyId,
      permissions: ["system:admin"],
      now: input.now,
    })
    if (proof instanceof Error || proof === "forbidden") return proof
    if (input.stepUpToken === null) return proof.assertions
    const hash = await new OpenPrincipalSecrets().hashRawSecret(input.stepUpToken)
    if (hash instanceof Error) return hash
    return [
      ...proof.assertions,
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN EXISTS (
    SELECT 1 FROM system_step_up_grants WHERE account_id = ${input.accountId} AND token_hash = ${hash}
      AND issued_at <= ${input.now.getTime()} AND expires_at > ${input.now.getTime()} AND revoked_at IS NULL AND last_used_at <= ${input.now.getTime()}
    ) THEN 1 ELSE json_extract('{}', 'system_human_authorization_changed') END`,
      ),
    ]
  }
}
