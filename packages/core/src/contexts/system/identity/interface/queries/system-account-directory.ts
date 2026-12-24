import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { AccountEntity } from "@open-base/core/system/identity/domain/entities/account.entity"
import { systemAccounts } from "@open-base/core/database/schema/system/identity/system-account"
import { eq, sql } from "drizzle-orm"

/** canonical System AccountEntity tableだけを読むD1 repository。 */
export class SystemAccountDirectory {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async find(accountId: AccountIdValue["value"]): Promise<AccountEntity | null | Error> {
    try {
      const database = this.c.var.database

      const rows = await database
        .select()
        .from(systemAccounts)
        .where(eq(systemAccounts.id, accountId))
        .limit(1)

      const row = rows.at(0)

      return row === undefined ? null : AccountEntity.create(row)
    } catch (error) {
      return error instanceof Error ? error : new Error("failed to read System AccountEntity")
    }
  }

  /** 指定されたAccountを一括復元し、欠損と停止状態を呼び出し元へそのまま返す。 */
  async findMany(
    accountIds: ReadonlyArray<AccountIdValue["value"]>,
  ): Promise<ReadonlyArray<AccountEntity> | Error> {
    if (accountIds.length === 0) {
      return []
    }

    try {
      const database = this.c.var.database

      const rows = await database
        .select()
        .from(systemAccounts)
        .where(
          sql`${systemAccounts.id} IN (SELECT value FROM json_each(${JSON.stringify([...new Set(accountIds)])}))`,
        )
        .orderBy(systemAccounts.id)

      const accounts: AccountEntity[] = []

      for (const row of rows) {
        const account = AccountEntity.create(row)

        if (account instanceof Error) {
          return account
        }

        accounts.push(account)
      }

      return Object.freeze(accounts)
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("failed to read System Accounts")
    }
  }
}
