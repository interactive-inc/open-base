import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { z } from "zod"

const identity = z.object({
  identityId: z.custom<IdentityIdValue["value"]>((value) => IdentityIdValue.isValid(value)),
  accountId: z.custom<AccountIdValue["value"]>((value) => AccountIdValue.isValid(value)),
  email: z.string().nullable(),
  updatedAt: z.number().int().nonnegative(),
  activatedAt: z.number().int().nullable(),
  revokedAt: z.number().int().nullable(),
  accountStatus: z.string(),
  principalKind: z.string().nullable(),
})

type SystemProvisionedIdentity = z.output<typeof identity>

/** 外部identityの現在版を読み、失効と同時更新を検査したprofile変更を準備する。 */
export class SystemProvisionedIdentities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(provider: string, subject: string): Promise<SystemProvisionedIdentity | null | Error> {
    try {
      const row = await toD1Statement(
        this.c.env.DB,
        sql`SELECT binding.id AS identityId,
        binding.account_id AS accountId, profile.email, profile.updated_at AS updatedAt,
        binding.activated_at AS activatedAt, binding.revoked_at AS revokedAt,
        account.status AS accountStatus, principal.kind AS principalKind
        FROM system_identity_bindings binding
        JOIN system_identity_profiles profile ON profile.identity_id = binding.id
        JOIN system_accounts account ON account.id = binding.account_id
        LEFT JOIN system_principals principal ON principal.account_id = account.id
        WHERE binding.provider = ${provider} AND binding.subject = ${subject}`,
      ).first()

      if (row === null) {
        return null
      }

      const parsed = identity.safeParse(row)

      return parsed.success
        ? parsed.data
        : new Error("invalid provisioned identity", { cause: parsed.error })
    } catch (cause) {
      return new Error("failed to read provisioned identity", { cause })
    }
  }

  prepareUpdate(
    input: Readonly<{
      current: SystemProvisionedIdentity
      email: string
      now: Date
    }>,
  ): ReadonlyArray<D1PreparedStatement> {
    return [
      toD1Statement(
        this.c.env.DB,
        sql`UPDATE system_identity_profiles
      SET email = ${input.email}, updated_at = max(updated_at + 1, ${input.now.getTime()})
      WHERE identity_id = ${input.current.identityId} AND updated_at = ${input.current.updatedAt}
        AND EXISTS (
          SELECT 1 FROM system_identity_bindings binding
          JOIN system_accounts account ON account.id = binding.account_id
          LEFT JOIN system_principals principal ON principal.account_id = account.id
          WHERE binding.id = ${input.current.identityId} AND account.id = ${input.current.accountId} AND account.status = 'active'
            AND binding.activated_at <= ${input.now.getTime()} AND binding.revoked_at IS NULL
            AND (principal.id IS NULL OR principal.kind = 'human')
        )`,
      ),
      toD1Statement(
        this.c.env.DB,
        sql`SELECT CASE WHEN changes() = 1 THEN 1 ELSE json_extract('', '$') END AS ok`,
      ),
    ]
  }

  prepareTargetGuard(
    accountId: AccountIdValue["value"],
    tokenVersion: number,
  ): D1PreparedStatement {
    return toD1Statement(
      this.c.env.DB,
      sql`SELECT CASE WHEN EXISTS (
      SELECT 1 FROM system_accounts account
      LEFT JOIN system_principals principal ON principal.account_id = account.id
      WHERE account.id = ${accountId} AND account.status = 'active' AND account.token_version = ${tokenVersion}
        AND (principal.id IS NULL OR principal.kind = 'human')
    ) THEN 1 ELSE json_extract('', '$') END AS ok`,
    )
  }
}
