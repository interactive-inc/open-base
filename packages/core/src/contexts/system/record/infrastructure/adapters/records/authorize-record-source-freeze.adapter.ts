import type { Context } from "@open-base/core/lib/database/execution-context"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import { AuthorizeHumanOperation } from "@open-base/core/system/authorization/interface/queries/authorize-human-operation"
import { AuthorizeSystemRead } from "@open-base/core/system/authorization/interface/queries/authorize-system-read"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"

type StepUp = Readonly<{ accountId: string; tokenHash: string; now: number }>
function stepUpSql(p: StepUp) {
  return sql`WITH evaluation AS (
  SELECT max(${p.now}, CAST((julianday('now')-2440587.5)*86400000 AS INTEGER)) AS at
) SELECT EXISTS (
  SELECT 1 FROM system_step_up_grants WHERE account_id=${p.accountId} AND token_hash=${p.tokenHash}
    AND issued_at <= (SELECT at FROM evaluation) AND expires_at > (SELECT at FROM evaluation)
    AND revoked_at IS NULL AND last_used_at IS NOT NULL AND last_used_at <= (SELECT at FROM evaluation)
) AS accepted`
}

/** 書込み停止の技術権限を人の現在の認証へ束縛し、再認証もDB確定時に再検査する。 */
export class AuthorizeRecordSourceFreezeAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async authorize(
    input: Readonly<{
      authentication: SystemReadAuthentication
      now: Date
      stepUpToken: string | null
    }>,
  ): Promise<
    | Readonly<{ actorAccountId: string; assertions: ReadonlyArray<D1PreparedStatement> }>
    | "forbidden"
    | Error
  > {
    const authentication = input.authentication

    if (authentication.machineCredentialId !== null) {
      return "forbidden"
    }

    const bearer = await new AuthorizeSystemRead(this.c).execute({
      authentication: authentication,
      at: input.now,
    })

    if (bearer instanceof Error) {
      return bearer
    }

    if (bearer === null || !bearer.permissionKeys.has("system:admin")) {
      return "forbidden"
    }

    const human = await new AuthorizeHumanOperation(this.c).execute({
      accountId: authentication.accountId,
      tokenVersion: authentication.tokenVersion,
      sessionFamilyId: authentication.sessionFamilyId,
      permissions: ["system:admin"],
      now: input.now,
    })

    if (human instanceof Error || human === "forbidden") {
      return human
    }

    const credentialGuards = bearer.assertions(input.now)

    if (credentialGuards instanceof Error) {
      return "forbidden"
    }

    const assertions = [...credentialGuards, ...human.assertions]

    if (input.stepUpToken !== null) {
      if (!/^[0-9a-f]{64}$/.test(input.stepUpToken)) {
        return "forbidden"
      }

      const hash = await new SystemPrincipalSecretService().hashRawSecret(input.stepUpToken)

      if (hash instanceof Error) {
        return hash
      }

      try {
        const parameters = {
          accountId: authentication.accountId,
          tokenHash: hash,
          now: input.now.getTime(),
        }

        const accepted = await toD1Statement(this.c.env.DB, stepUpSql(parameters)).first<number>(
          "accepted",
        )

        if (accepted !== 1) {
          return "forbidden"
        }

        assertions.push(
          toD1Statement(
            this.c.env.DB,
            sql`SELECT CASE WHEN (${stepUpSql(parameters)})=1 THEN 1
          ELSE json_extract('{}','record_source_freeze_authorization_changed') END`,
          ),
        )
      } catch (cause) {
        return new Error("record source freeze authorization unavailable", { cause })
      }
    }

    return { actorAccountId: authentication.accountId, assertions }
  }
}
