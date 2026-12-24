import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { systemActiveAccounts } from "@open-base/core/database/schema/system/identity/system-active-account"
import { eq } from "drizzle-orm"

type Props = Readonly<{ accountId: AccountIdValue["value"] }>

/** Accountが存在し、今も有効かを答える。 */
export class IsAccountActive {
  constructor(private readonly c: Context) {}

  async execute(props: Props): Promise<boolean | Error> {
    try {
      const rows = await this.c.var.database
        .select({ accountId: systemActiveAccounts.accountId })
        .from(systemActiveAccounts)
        .where(eq(systemActiveAccounts.accountId, props.accountId))

      return rows.length > 0
    } catch (cause) {
      return new Error("failed to read the active System Account", { cause })
    }
  }
}
