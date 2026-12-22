import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAccountDisplayNameProjectionAdapter } from "@open-base/core/company/profile/infrastructure/adapters/account-profile/company-account-display-name-projection.adapter"
import { companyAccountProfiles } from "@open-base/core/database/schema/company/profile/profiles"
import { and, asc, inArray, sql } from "drizzle-orm"
import { z } from "zod"

type DisplayNameQuery = Readonly<{
  organizationIds: ReadonlyArray<string>
  accountIds: ReadonlyArray<string>
  now: string
  timeZone: string | undefined
}>

/** 参照可能な会社の表示名を同一時点で読み、複数会社ではorganization ID順に選ぶ。 */
export class ReadCompanyAccountDisplayNamesAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async readCompanyAccountDisplayNames(
    query: DisplayNameQuery,
  ): Promise<ReadonlyMap<string, string>> {
    if (query.accountIds.length === 0 || query.organizationIds.length === 0) {
      return new Map()
    }

    const database = this.c.var.database

    const names = await database
      .select({
        accountId: companyAccountProfiles.accountId,
        displayName: new CompanyAccountDisplayNameProjectionAdapter(this.c).project(
          {
            now: new Date(query.now),
            timeZone: query.timeZone,
          },
          companyAccountProfiles,
        ),
      })
      .from(companyAccountProfiles)
      .where(
        and(
          inArray(
            companyAccountProfiles.accountId,
            sql`(SELECT value FROM json_each(${JSON.stringify([...new Set(query.accountIds)])}))`,
          ),
          query.organizationIds.includes("*")
            ? undefined
            : inArray(
                companyAccountProfiles.organizationId,
                sql`(SELECT value FROM json_each(${JSON.stringify([...new Set(query.organizationIds)])}))`,
              ),
        ),
      )
      .orderBy(asc(companyAccountProfiles.organizationId), asc(companyAccountProfiles.accountId))

    const result = new Map<string, string>()

    for (const name of z
      .array(z.object({ accountId: z.string().min(1), displayName: z.string().min(1).nullable() }))
      .parse(names)) {
      if (name.displayName !== null && !result.has(name.accountId)) {
        result.set(name.accountId, name.displayName)
      }
    }

    return result
  }
}
