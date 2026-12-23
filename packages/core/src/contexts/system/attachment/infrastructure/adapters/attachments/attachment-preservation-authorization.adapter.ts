import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"

/** 保全の参照・変更に必要な人の権限と再認証をtransactionでも照合する。 */
export class AttachmentPreservationAuthorizationAdapter {
  constructor(private readonly c: Context) {}
  async authorize(
    input: Readonly<{
      accountId: string
      tokenVersion: number
      sessionFamilyId: string | null
      now: Date
      stepUpToken: string | null
    }>,
  ): Promise<ReadonlyArray<D1PreparedStatement> | "forbidden" | Error> {
    const authorization = new AuthorizeHumanOperation(this.c)

    const proof = await authorization.execute({
      accountId: input.accountId,
      tokenVersion: input.tokenVersion,
      sessionFamilyId: input.sessionFamilyId,
      permissions: ["system:admin"],
      now: input.now,
    })

    if (proof instanceof Error || proof === "forbidden") {
      return proof
    }

    if (input.stepUpToken === null) {
      return proof.assertions
    }

    const secrets = new SystemPrincipalSecretService()
    const hash = await secrets.hashRawSecret(input.stepUpToken)

    if (hash instanceof Error) {
      return hash
    }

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
