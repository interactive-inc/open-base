import type { Context } from "@open-base/core/lib/database/execution-context"
import { CompanyAuthoritySnapshotAdapter } from "@open-base/core/company/organization/infrastructure/adapters/organization/company-authority-snapshot.adapter"
import { OpenTaskApprovalGuard } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import { type SystemTaskApprovalTarget } from "@open-base/core/system/workflow/interface/operations/open-task-approval-guard"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"

type Props = Readonly<{
  approvalTask?: SystemTaskApprovalTarget
  employeeCodes: ReadonlyArray<string>
  accountIds: ReadonlyArray<AccountId>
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

      return new OpenTaskApprovalGuard(this.c)
        .withAuthorization({
          approvalTask: props.approvalTask,
        })
        .prepare(snapshots.requireUnchanged(references, snapshot))
    } catch (cause) {
      return cause instanceof Error
        ? cause
        : new Error("failed to capture Company authority snapshot", { cause })
    }
  }
}
