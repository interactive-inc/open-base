import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, eq, sql } from "drizzle-orm"
import {
  systemIdentityBindings as bindings,
  systemIdentityProfiles as profiles,
} from "@open-base/core/database/schema/system/identity/system-core"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { systemPrincipals } from "@open-base/core/database/schema/system/identity/system-principal"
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
    const found = await this.findMany(provider, [subject])

    return found instanceof Error ? found : (found.get(subject) ?? null)
  }

  async findMany(
    provider: string,
    subjects: ReadonlyArray<string>,
  ): Promise<ReadonlyMap<string, SystemProvisionedIdentity> | Error> {
    const found = new Map<string, SystemProvisionedIdentity>()

    if (subjects.length === 0) {
      return found
    }

    try {
      const rows = await this.c.var.database
        .select({
          subject: bindings.subject,
          identityId: bindings.id,
          accountId: bindings.accountId,
          email: profiles.email,
          updatedAt: sql<number>`${profiles.updatedAt}`,
          activatedAt: sql<number | null>`${bindings.activatedAt}`,
          revokedAt: sql<number | null>`${bindings.revokedAt}`,
          accountStatus: systemAccounts.status,
          principalKind: systemPrincipals.kind,
        })
        .from(bindings)
        .innerJoin(profiles, eq(profiles.identityId, bindings.id))
        .innerJoin(systemAccounts, eq(systemAccounts.id, bindings.accountId))
        .leftJoin(systemPrincipals, eq(systemPrincipals.accountId, systemAccounts.id))
        .where(
          and(
            sql`${bindings.provider} = ${provider}`,
            sql`${bindings.subject} IN (SELECT value FROM json_each(${JSON.stringify(subjects)}))`,
          ),
        )

      for (const row of rows) {
        const parsed = identity.safeParse(row)

        if (!parsed.success) {
          return new Error("invalid provisioned identity", { cause: parsed.error })
        }

        found.set(row.subject, parsed.data)
      }

      return found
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
