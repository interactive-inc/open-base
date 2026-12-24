import type { AccountIdValue } from "@open-base/core/system/identity/domain/values/account-id.value"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAuthoritySnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/company-authority-snapshot.adapter"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"

type Props = Readonly<{
  employeeCodes: ReadonlyArray<string>
  accountIds: ReadonlyArray<AccountIdValue["value"]>
}>

/** Companyの資格参照とSystemの判断保存の間に起きた変更を、同じbatch内で拒否する。 */
export class CompanyAuthoritySnapshotGuard {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<D1PreparedStatement | Error> {
    try {
      const references = JSON.stringify({
        employeeCodes: [...new Set(props.employeeCodes)].sort(),
        accountIds: [...new Set(props.accountIds)].sort(),
      })

      const snapshots = new CompanyAuthoritySnapshotAdapter(this.c)
      const snapshot = await snapshots.findSnapshot(references)

      if (snapshot instanceof Error) {
        return snapshot
      }

      return toD1Statement(this.c.env.DB, snapshots.requireUnchanged(references, snapshot))
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to capture Company authority snapshot", { cause })
    }
  }
}
