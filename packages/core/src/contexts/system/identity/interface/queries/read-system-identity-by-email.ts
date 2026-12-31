import { IdentityIdValue } from "@open-base/core/system/identity/domain/values/identity-id.value"
import { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  systemIdentityBindings as bindings,
  systemIdentityProfiles as profiles,
} from "@open-base/core/database/schema/system/identity/system-core"
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm"

type SystemIdentityByEmail = Readonly<{
  accountId: AccountIdValue["value"]
  identityId: IdentityIdValue["value"]
}>

type Props = Readonly<{
  email: string
}>

/** 確認済みのメールアドレスを持つ有効なログイン方法を検索する。 */
export class ReadSystemIdentityByEmail {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<SystemIdentityByEmail | null | Error> {
    const matches = await this.findMany([props.email])

    return matches instanceof Error ? matches : (matches.values().next().value ?? null)
  }

  /** 同じアドレスで複数のログイン方法を持つときも、一件の照会と同じ優先順で選ぶ。 */
  async findMany(
    emails: readonly string[],
  ): Promise<ReadonlyMap<string, SystemIdentityByEmail> | Error> {
    const matches = new Map<string, SystemIdentityByEmail>()

    if (emails.length === 0) {
      return matches
    }

    try {
      const rows = await this.c.var.database
        .select({
          email: sql<string>`lower(${profiles.email})`,
          identityId: bindings.id,
          accountId: bindings.accountId,
        })
        .from(profiles)
        .innerJoin(bindings, eq(bindings.id, profiles.identityId))
        .where(
          and(
            sql`lower(${profiles.email}) IN (SELECT lower(value) FROM json_each(${JSON.stringify(emails)}))`,
            eq(profiles.emailVerified, true),
            isNotNull(bindings.activatedAt),
            isNull(bindings.revokedAt),
          ),
        )
        .orderBy(
          sql`CASE WHEN ${bindings.provider} = 'password' THEN 0 ELSE 1 END`,
          bindings.createdAt,
          bindings.id,
        )

      for (const row of rows) {
        if (!matches.has(row.email)) {
          matches.set(
            row.email,
            Object.freeze({
              accountId: new AccountIdValue({ value: row.accountId }).value,
              identityId: new IdentityIdValue({ value: row.identityId }).value,
            }),
          )
        }
      }

      return matches
    } catch (caught) {
      return caught instanceof Error ? caught : new Error("failed to find System Identity by email")
    }
  }
}
