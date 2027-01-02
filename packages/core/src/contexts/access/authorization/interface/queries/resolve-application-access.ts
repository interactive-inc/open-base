import type { ApplicationEntity } from "@open-base/core/access/authorization/domain/entities/application.entity"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { ApplicationRepository } from "@open-base/core/access/authorization/infrastructure/repositories/application.repository"
import { sql } from "drizzle-orm"
import { jwtVerify } from "jose"
import { z } from "zod"

const claims = z.object({
  sub: z.string().min(1).max(255),
  jti: z.string().min(1).max(512),
  iat: z.number().int(),
  exp: z.number().int(),
  aud: z.string(),
  client_id: z.string(),
  scope: z
    .string()
    .max(128)
    .regex(/^(?:whoami|permissions:read)(?: (?:whoami|permissions:read))?$/),
  act: z.never().optional(),
})

type Props = Readonly<{
  applicationId: string
  token: string
  env: Parameters<ApplicationEntity["conflictsWith"]>[0]
}>

/** アプリ専用の本人照会。通常の認証には合流させず、権限を行使できる資格も発行しない。 */
export class ResolveApplicationAccess {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (props.token.length > 8192) {
      return null
    }

    const app = await new ApplicationRepository(this.c).find(props.applicationId)

    if (app instanceof Error) {
      return app
    }

    if (!app?.access) {
      return null
    }

    const policy = app.access

    if (app.conflictsWith(props.env)) {
      return null
    }

    const now = this.c.var.now()
    let verified

    try {
      verified = await jwtVerify(props.token, policy.public_key, {
        algorithms: ["EdDSA"],
        typ: "at+jwt",
        issuer: policy.issuer,
        audience: policy.audience,
        currentDate: now,
        maxTokenAge: 300,
      })
    } catch {
      return null
    }

    const parsed = claims.safeParse(verified.payload)

    if (!parsed.success || verified.protectedHeader.kid !== policy.public_key.kid) {
      return null
    }

    const verifiedClaims = parsed.data
    const scopes = verifiedClaims.scope.split(" ")

    if (
      verifiedClaims.client_id !== app.key ||
      verifiedClaims.exp <= verifiedClaims.iat ||
      verifiedClaims.exp - verifiedClaims.iat > 300 ||
      new Set(scopes).size !== scopes.length ||
      scopes.some((operation) => !policy.operations.some((allowed) => allowed === operation))
    ) {
      return null
    }

    // 検証中の設定変更・本人確認の失効・権限の取り消しも、一つの読み取りで反映する。
    try {
      const query = await toD1Statement(
        this.c.env.DB,
        sql`SELECT DISTINCT account.id AS account_id, permission.permission_key AS permission_key
          FROM system_applications app
          JOIN system_identity_bindings identity ON identity.provider = 'oidc'
            AND identity.subject = ${verifiedClaims.sub}
            AND identity.id IN (SELECT value FROM json_each(app.access_json, '$.identity_binding_ids'))
            AND identity.created_at <= ${now.getTime()}
            AND identity.activated_at IS NOT NULL AND identity.activated_at <= ${now.getTime()}
            AND identity.revoked_at IS NULL
          JOIN system_accounts account ON account.id = identity.account_id
            AND account.status = 'active' AND account.closed_at IS NULL AND account.created_at <= ${now.getTime()}
          LEFT JOIN system_account_role_bindings binding ON binding.account_id = account.id
            AND binding.resource_type IS NULL AND binding.resource_id IS NULL AND binding.created_at <= ${now.getTime()}
            AND (binding.revoked_at IS NULL OR binding.revoked_at > ${now.getTime()})
          LEFT JOIN system_iam_roles role ON role.id = binding.role_id AND role.resource_type IS NULL
            AND role.created_at <= ${now.getTime()}
          LEFT JOIN system_iam_role_permissions permission ON permission.role_id = role.id
            AND permission.permission_key IN (
              SELECT json_extract(value, '$.key') FROM json_each(app.permissions_json)
              WHERE json_extract(value, '$.retired') = 0
            )
          WHERE app.id = ${app.id} AND app.revision = ${app.revision}
            AND NOT EXISTS (SELECT 1 FROM system_principals p WHERE p.account_id = account.id AND (p.kind <> 'human' OR p.created_at > ${now.getTime()}))
          ORDER BY permission_key`,
      ).all<{ account_id: string; permission_key: string | null }>()

      const account = query.results[0]?.account_id

      if (account === undefined || query.results.some((row) => row.account_id !== account)) {
        return null
      }

      return {
        ...(scopes.includes("whoami") ? { account_id: account } : {}),
        ...(scopes.includes("permissions:read")
          ? {
              permission_keys: query.results.flatMap((row) =>
                row.permission_key === null ? [] : [row.permission_key],
              ),
            }
          : {}),
      }
    } catch (error) {
      return error instanceof Error ? error : new Error("application access unavailable")
    }
  }
}
